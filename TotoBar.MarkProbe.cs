using System;
using System.Drawing;

internal static class TotoBarMarkProbe
{
    private static void Main()
    {
        Run("campione-ordinato-n007.png", 0, false, false);
        Run("campione-inclinato-n012.png", 1, true, false);
        Run("campione-bassa-luce-n003.png", 2, false, true);
    }
    private static void Run(string file, int pattern, bool slant, bool dim)
    {
        using (var b = new Bitmap("test-campioni/" + file))
        {
            int errors = 0;
            for (int row = 0; row < 14; row++)
            {
                int[] counts = new int[3];
                for (int pick = 0; pick < 3; pick++)
                {
                    float x = 840 + pick * 75 + 23.5f;
                    float y = 235 + row * 95 + 39f;
                    if (slant) { float nx = x * (float)Math.Cos(2.2 * Math.PI / 180) - y * (float)Math.Sin(2.2 * Math.PI / 180) + 45; y = x * (float)Math.Sin(2.2 * Math.PI / 180) + y * (float)Math.Cos(2.2 * Math.PI / 180) + 28; x = nx; }
                    else if (dim) { x += 45; y += 28; }
                    int cx = (int)Math.Round(x), cy = (int)Math.Round(y);
                    for (int yy = cy - 14; yy <= cy + 14; yy++) for (int xx = cx - 14; xx <= cx + 14; xx++)
                    {
                        Color c = b.GetPixel(xx, yy);
                        if ((c.R + c.G + c.B) / 3 < 145) counts[pick]++;
                    }
                }
                int actual = counts[0] > counts[1] && counts[0] > counts[2] ? 0 : counts[1] > counts[2] ? 1 : 2;
                int expected = pattern == 0 ? row % 3 : pattern == 1 ? (row + 1) % 3 : (2 - row % 3 + 3) % 3;
                if (actual != expected) errors++;
                Console.WriteLine(file + " row " + row + " counts " + String.Join(",", counts) + " got " + actual + " expected " + expected);
            }
            Console.WriteLine(file + " errors=" + errors + "/14");
        }
    }
}
