using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;

internal static class TotoBarGenerateSamples
{
    private static readonly string[] Matches = {
        "Fiorentina - Bologna", "Torino - Cagliari", "Venezia - Monza", "Genoa - Udinese",
        "Atalanta - Napoli", "Nottingham Forest - Everton", "Arsenal - Manchester United",
        "Celta Vigo - Atletico Madrid", "Palermo - Virtus Entella", "Catanzaro - Arezzo",
        "Cambuur - Groningen", "Schalke 04 - Borussia Monchengladbach", "Estrela - Maritimo",
        "Deportivo La Coruna - Real Madrid"
    };

    private static void Main()
    {
        string folder = Path.Combine(Environment.CurrentDirectory, "test-campioni");
        Directory.CreateDirectory(folder);
        Make(folder, "campione-ordinato-n007.png", 7, 0, false, false);
        Make(folder, "campione-inclinato-n012.png", 12, 1, true, false);
        Make(folder, "campione-bassa-luce-n003.png", 3, 2, false, true);
        File.WriteAllText(Path.Combine(folder, "attesi.txt"),
            "campione-ordinato-n007: id=7 picks=1,X,2,1,X,2,1,X,2,1,X,2,1,X bonus=5 score=2:1\r\n" +
            "campione-inclinato-n012: id=12 picks=2,1,X,2,1,X,2,1,X,2,1,X,2,1 bonus=8 score=0:0\r\n" +
            "campione-bassa-luce-n003: id=3 picks=X,2,1,X,2,1,X,2,1,X,2,1,X,2 bonus=12 score=3:2\r\n");
        Console.WriteLine("Creati 3 campioni sintetici in test-campioni.");
    }

    private static void Make(string folder, string filename, int number, int pattern, bool slant, bool lowLight)
    {
        const int width = 1275, height = 1754;
        using (var bitmap = new Bitmap(width, height, PixelFormat.Format24bppRgb))
        using (var graphics = Graphics.FromImage(bitmap))
        using (var print = new Font("Arial", 25, FontStyle.Regular))
        using (var small = new Font("Arial", 18, FontStyle.Regular))
        using (var hand = new Font("Ink Free", 35, FontStyle.Regular))
        using (var handSmall = new Font("Ink Free", 29, FontStyle.Regular))
        using (var black = new SolidBrush(Color.FromArgb(30, 30, 30)))
        using (var pen = new Pen(pattern == 1 ? Color.FromArgb(24, 66, 133) : Color.FromArgb(35, 35, 35), 7))
        {
            graphics.SmoothingMode = SmoothingMode.AntiAlias;
            graphics.Clear(Color.FromArgb(250, 249, 245));
            graphics.DrawString("TOTO BAR · SCHEDINA", new Font("Arial", 32, FontStyle.Bold), black, 70, 50);
            graphics.DrawString("N. " + number.ToString("000"), new Font("Arial", 29, FontStyle.Bold), black, 890, 55);
            graphics.DrawString("Nome:   Giulia Conti", handSmall, black, 70, 118);
            graphics.DrawString("Segna una X per riga · Scegli un bonus e scrivi il risultato", small, black, 70, 176);
            for (int i = 0; i < 14; i++)
            {
                int y = 235 + i * 95;
                graphics.DrawLine(Pens.Gainsboro, 58, y + 78, 1215, y + 78);
                graphics.DrawString((i + 1).ToString("00"), small, Brushes.DimGray, 65, y + 16);
                graphics.DrawString(Matches[i], print, black, 132, y + 8);
                string[] choices = { "1", "X", "2" };
                int selected = pattern == 0 ? i % 3 : pattern == 1 ? (i + 1) % 3 : (2 - i % 3 + 3) % 3;
                for (int j = 0; j < 3; j++)
                {
                    int x = 840 + j * 75;
                    graphics.DrawRectangle(Pens.Black, x, y + 17, 47, 44);
                    graphics.DrawString(choices[j], small, black, x + 15, y + 24);
                    if (j == selected) DrawMark(graphics, pen, x, y, pattern, i);
                }
                graphics.DrawString("☆", small, black, 1085, y + 20);
                graphics.DrawString("__:__", small, black, 1122, y + 22);
            }
            int bonus = pattern == 0 ? 5 : pattern == 1 ? 8 : 12;
            int by = 235 + bonus * 95;
            graphics.DrawEllipse(new Pen(Color.Black, 3), 1080, by + 15, 44, 44);
            graphics.DrawString(pattern == 0 ? "2:1" : pattern == 1 ? "0:0" : "3:2", handSmall, black, 1125, by + 18);
            if (slant || lowLight)
            {
                using (var transformed = new Bitmap(width + 90, height + 60))
                using (var g = Graphics.FromImage(transformed))
                {
                    g.Clear(Color.FromArgb(239, 238, 230));
                    g.TranslateTransform(45, 28);
                    if (slant) g.RotateTransform(2.2f);
                    g.DrawImage(bitmap, 0, 0);
                    if (lowLight) { using (var shade = new SolidBrush(Color.FromArgb(45, 45, 40, 30))) g.FillRectangle(shade, 0, 0, width, height); }
                    transformed.Save(Path.Combine(folder, filename), ImageFormat.Png);
                }
            }
            else bitmap.Save(Path.Combine(folder, filename), ImageFormat.Png);
        }
    }

    private static void DrawMark(Graphics g, Pen pen, int x, int y, int pattern, int row)
    {
        float shift = (row % 4) * 2.4f;
        if (pattern == 0)
        {
            g.DrawLine(pen, x + 8 + shift, y + 37, x + 19 + shift, y + 49);
            g.DrawLine(pen, x + 19 + shift, y + 49, x + 41, y + 8);
        }
        else if (pattern == 1)
        {
            g.DrawLine(pen, x + 9, y + 10 + shift, x + 41, y + 51);
            g.DrawLine(pen, x + 41, y + 10, x + 8, y + 49 - shift);
        }
        else
        {
            g.DrawArc(pen, x + 5, y + 5 + shift, 39, 39, 12, 320);
            g.DrawLine(pen, x + 9, y + 34, x + 22, y + 47);
        }
    }
}
