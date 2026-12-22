"""Allena la rete delle cifre del bonus e scrive cifre-rete.js.

Uso (serve PyTorch, circa 5 minuti su 4 processori):  python3 dev/cifre/allena.py
Dati: MNIST (Yann LeCun e Corinna Cortes, CC BY-SA 3.0), piu' "1" e "7" all'italiana disegnati qui,
con deformazioni simili alle foto (tratto sottile o grosso, penna che salta, sfocatura).
Controllo finale sulle cifre vere di una foto di schedina (cifre-vere.json).
"""
import gzip, json, os, time, base64, urllib.request
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); CACHE = os.path.join(HERE, 'mnist')
torch.set_num_threads(os.cpu_count() or 4); torch.manual_seed(1); np.random.seed(1)

def mnist(name, off):
    os.makedirs(CACHE, exist_ok=True); f = os.path.join(CACHE, name + '.gz')
    if not os.path.exists(f): urllib.request.urlretrieve('https://storage.googleapis.com/cvdf-datasets/mnist/' + name + '.gz', f)
    return np.frombuffer(gzip.open(f).read(), np.uint8, offset=off)

def renorm(x):
    # come nel telefono: riquadro della cifra -> lato lungo 20 px, centrato sul baricentro in 28x28
    out = torch.zeros_like(x)
    xs = x[:,0].numpy()
    for i in range(len(xs)):
        a = xs[i]; ys_, xs_ = np.nonzero(a > 0.15)
        if len(ys_) == 0: continue
        y0,y1,x0,x1 = ys_.min(), ys_.max()+1, xs_.min(), xs_.max()+1
        crop = torch.tensor(a[y0:y1,x0:x1])[None,None]
        h,w = crop.shape[-2:]; s = 20/max(h,w); nh,nw = max(1,round(h*s)), max(1,round(w*s))
        crop = F.interpolate(crop, size=(nh,nw), mode='bilinear', align_corners=False)[0,0].numpy()
        tot = crop.sum(); cy = (crop.sum(1)*np.arange(nh)).sum()/tot; cx = (crop.sum(0)*np.arange(nw)).sum()/tot
        oy = int(round(14-cy)); ox = int(round(14-cx))
        oy = min(max(oy,0),28-nh); ox = min(max(ox,0),28-nw)
        out[i,0,oy:oy+nh,ox:ox+nw] = torch.tensor(crop)
    return out


import torch, numpy as np
def strokes(segs, thick):
    # segs: list of (x0,y0,x1,y1) in 0..1 coords; returns 28x28 image via distance field
    yy, xx = torch.meshgrid(torch.arange(28)+0.5, torch.arange(28)+0.5, indexing='ij')
    img = torch.zeros(28,28)
    for x0,y0,x1,y1 in segs:
        x0,y0,x1,y1 = [v*28 for v in (x0,y0,x1,y1)]
        dx, dy = x1-x0, y1-y0; L = dx*dx+dy*dy+1e-6
        t = (((xx-x0)*dx+(yy-y0)*dy)/L).clamp(0,1)
        d = torch.sqrt((xx-(x0+t*dx))**2+(yy-(y0+t*dy))**2)
        img = torch.maximum(img, (1-(d-thick/2)).clamp(0,1))
    return img
def euro1(rng):
    top=(0.5+rng.uniform(-0.05,0.05), 0.15+rng.uniform(-0.03,0.03)); bot=(0.5+rng.uniform(-0.08,0.08), 0.85+rng.uniform(-0.03,0.03))
    fl=rng.uniform(0.15,0.4); ang=rng.uniform(0.3,1.1)
    flag=(top[0]-fl*np.cos(ang)*0.8, top[1]+fl*np.sin(ang)*0.8)
    segs=[(*flag,*top),(*top,*bot)]
    if rng.random()<0.25: w=rng.uniform(0.12,0.22); segs.append((bot[0]-w,bot[1],bot[0]+w,bot[1]))
    return segs
def euro7(rng):
    a=(0.25+rng.uniform(-0.05,0.05),0.18+rng.uniform(-0.04,0.04)); b=(0.75+rng.uniform(-0.05,0.05),0.17+rng.uniform(-0.04,0.04)); c=(0.42+rng.uniform(-0.1,0.1),0.85)
    segs=[(*a,*b),(*b,*c)]
    if rng.random()<0.7:
        m=(b[0]+c[0])/2,(b[1]+c[1])/2; w=rng.uniform(0.12,0.2); segs.append((m[0]-w,m[1]+rng.uniform(-0.03,0.03),m[0]+w,m[1]))
    if rng.random()<0.3: segs.insert(0,(a[0],a[1]+0.08,a[0],a[1]))
    return segs
def make(n, seed=0):
    rng=np.random.default_rng(seed); X=[];Y=[]
    for i in range(n):
        if i%3: X.append(strokes(euro1(rng), rng.uniform(1.2,3.0))); Y.append(1)
        else: X.append(strokes(euro7(rng), rng.uniform(1.2,3.0))); Y.append(7)
    return torch.stack(X)[:,None], torch.tensor(Y)

Xtr = torch.tensor(mnist('train-images-idx3-ubyte', 16).reshape(-1, 1, 28, 28), dtype=torch.float32) / 255
Xte = torch.tensor(mnist('t10k-images-idx3-ubyte', 16).reshape(-1, 1, 28, 28), dtype=torch.float32) / 255
ytr = torch.tensor(mnist('train-labels-idx1-ubyte', 8), dtype=torch.long); yte = torch.tensor(mnist('t10k-labels-idx1-ubyte', 8), dtype=torch.long)
Xtr_n, Xte_n = renorm(Xtr), renorm(Xte)
Xs, ys = make(9000, 5); Xtr_n = torch.cat([Xtr_n, Xs]); ytr = torch.cat([ytr, ys])
vere = json.load(open(os.path.join(HERE, 'cifre-vere.json')))
Xr = torch.tensor(vere['immagini'], dtype=torch.float32).view(-1, 1, 28, 28) / 255; yr = torch.tensor(vere['etichette'])

def renorm_batch(x, thr=0.15):
    # versione vettoriale: riquadro -> lato lungo 20 -> centro di massa a (14,14), come nel telefono
    n = x.shape[0]; out = torch.zeros_like(x)
    m = x[:,0] > thr
    rows = m.any(2); cols = m.any(1)
    ar = torch.arange(28)
    big = torch.tensor(1000)
    y0 = torch.where(rows, ar, big).min(1).values; y1 = torch.where(rows, ar, -big).max(1).values
    x0 = torch.where(cols, ar, big).min(1).values; x1 = torch.where(cols, ar, -big).max(1).values
    ok = y1 >= y0
    h = (y1-y0+1).clamp(min=1).float(); w = (x1-x0+1).clamp(min=1).float(); s = 20/torch.maximum(h,w)
    # affine: output pixel -> input coords; first scale crop to (w*s,h*s) placed at top-left then shift by COM
    cy = (y0+y1+1).float()/2; cx = (x0+x1+1).float()/2
    th = torch.zeros(n,2,3); th[:,0,0] = 1/s; th[:,1,1] = 1/s
    # center crop center at 14,14 (approximately; COM refinement below)
    th[:,0,2] = (cx - 14/s)/14 - 1 + 1/s* (14/14) ; th[:,1,2] = (cy - 14/s)/14 - 1 + 1/s
    g = F.affine_grid(th, x.shape, align_corners=False); r = F.grid_sample(x, g, align_corners=False, mode='bilinear')
    # sposta sul centro di massa
    tot = r.sum((2,3)).clamp(min=1e-6)[:,0]; my = (r[:,0].sum(2)*ar).sum(1)/tot; mx = (r[:,0].sum(1)*ar).sum(1)/tot
    th2 = torch.zeros(n,2,3); th2[:,0,0]=1; th2[:,1,1]=1; th2[:,0,2]=(mx-13.5)/14; th2[:,1,2]=(my-13.5)/14
    r = F.grid_sample(r, F.affine_grid(th2, x.shape, align_corners=False), align_corners=False)
    r = torch.where(ok[:,None,None,None], r, x)
    mxv = r.amax((1,2,3),keepdim=True).clamp(min=0.05)
    return (r/mxv).clamp(0,1)

def augment(x):
    n = x.shape[0]
    ang = (torch.rand(n)-0.5)*2*0.3; sh = (torch.rand(n)-0.5)*2*0.4; sc = 0.85+torch.rand(n)*0.3
    sx = sc*(0.7+torch.rand(n)*0.6)
    c, s = torch.cos(ang), torch.sin(ang)
    th = torch.zeros(n,2,3)
    th[:,0,0]=c/sx; th[:,0,1]=-s/sx+sh; th[:,1,0]=s/sc; th[:,1,1]=c/sc
    th[:,:,2]=(torch.rand(n,2)-0.5)*0.2
    g = F.affine_grid(th, x.shape, align_corners=False)
    # deformazione elastica leggera
    d = torch.randn(n,2,4,4)*0.06; d = F.interpolate(d, size=(28,28), mode='bicubic', align_corners=False).permute(0,2,3,1)
    x = F.grid_sample(x, g+d, align_corners=False)
    r = torch.rand(n)
    thick = F.max_pool2d(x,3,1,1); thin = F.pad(-F.max_pool2d(-x,2,1,0),(0,1,0,1))
    x = torch.where((r<0.2)[:,None,None,None], thick, torch.where((r>0.55)[:,None,None,None], torch.maximum(thin, x*0.35), x))
    # buchi nel tratto (penna che salta) 
    holes = (torch.rand(n,1,7,7) < 0.08).float(); holes = F.interpolate(holes, size=(28,28), mode='nearest')
    hm = (torch.rand(n) < 0.5)[:,None,None,None]
    x = torch.where(hm, x*(1-holes), x)
    k = torch.tensor([[1,2,1],[2,4,2],[1,2,1]],dtype=torch.float32)/16
    b = F.conv2d(x, k[None,None], padding=1); m = (torch.rand(n)<0.5)[:,None,None,None]; x = torch.where(m,b,x)
    x = x*(0.5+torch.rand(n,1,1,1)*0.5) + torch.randn_like(x)*0.03*torch.rand(n,1,1,1)
    x = x.clamp(0,1)
    return renorm_batch(x)

class Net(nn.Module):
    def __init__(s):
        super().__init__(); s.c1=nn.Conv2d(1,12,3,padding=1); s.c2=nn.Conv2d(12,24,3,padding=1); s.f1=nn.Linear(24*49,48); s.f2=nn.Linear(48,10)
    def forward(s,x):
        x=F.max_pool2d(F.relu(s.c1(x)),2); x=F.max_pool2d(F.relu(s.c2(x)),2); return s.f2(F.relu(F.dropout(s.f1(x.flatten(1)),0.15,s.training)))
def prep(x): return (x/x.amax((1,2,3),keepdim=True).clamp(min=0.05)).clamp(0,1)
net=Net(); opt=torch.optim.Adam(net.parameters(),2e-3)
E=int(__import__('sys').argv[1]) if len(__import__('sys').argv)>1 else 14
for ep in range(E):
    perm=torch.randperm(len(Xtr_n)); net.train(); t=time.time()
    for g in opt.param_groups: g['lr']=2e-3*0.5*(1+np.cos(np.pi*ep/E))
    for i in range(0,len(perm),256):
        idx=perm[i:i+256]; x=augment(Xtr_n[idx]); y=ytr[idx]
        loss=F.cross_entropy(net(x),y, label_smoothing=0.05); opt.zero_grad(); loss.backward(); opt.step()
    net.eval()
    with torch.no_grad():
        acc=(net(prep(Xte_n)).argmax(1)==yte).float().mean().item()
        acca=(net(augment(Xte_n)).argmax(1)==yte).float().mean().item()
        pr=F.softmax(net(Xr),1); 
    print(ep,'test',round(acc,4),'aug',round(acca,4),'real',pr.argmax(1).tolist(), [round(pr[i,yr[i]].item(),2) for i in range(len(yr))], round(time.time()-t), flush=True)
sd = net.state_dict()

parts, meta = [], []
for k in ['c1.weight', 'c1.bias', 'c2.weight', 'c2.bias', 'f1.weight', 'f1.bias', 'f2.weight', 'f2.bias']:
    a = sd[k].numpy().astype(np.float32).ravel(); s = float(np.abs(a).max() / 127) or 1.0
    parts.append(np.clip(np.round(a / s), -127, 127).astype(np.int8).tobytes()); meta.append([k, len(a), s])
blob = base64.b64encode(b''.join(parts)).decode()
js = f"""/* Toto Bar - rete per leggere le cifre scritte a mano del risultato bonus.
 * Piccola rete convoluzionale (circa 59 mila pesi, int8) allenata su MNIST (Yann LeCun e
 * Corinna Cortes, CC BY-SA 3.0) con deformazioni simili alle foto di penna su carta.
 * Si rigenera con dev/cifre/allena.py. */
window.TBDigitWeights = {{ layers: {json.dumps(meta)}, data: '{blob}' }};
"""
open(os.path.join(ROOT, 'cifre-rete.js'), 'w').write(js); print('scritto cifre-rete.js')
