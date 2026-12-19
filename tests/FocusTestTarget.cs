using System;
using System.Windows.Forms;

// Small disposable window used by win-close.integration.test.mjs.
// The timer guarantees that even a failed test leaves no window behind.
public static class FocusTestTarget
{
    [STAThread]
    public static void Main(string[] args)
    {
        Application.EnableVisualStyles();
        var form = new Form();
        form.Text = "DeepSeek Focus Dummy App";
        form.Width = 360;
        form.Height = 150;
        form.StartPosition = FormStartPosition.Manual;
        form.Left = 40;
        form.Top = 40;
        var label = new Label();
        label.Text = "Temporary focus-test window";
        label.Dock = DockStyle.Fill;
        label.TextAlign = System.Drawing.ContentAlignment.MiddleCenter;
        form.Controls.Add(label);
        if (Array.IndexOf(args, "--ignore-close") >= 0)
        {
            form.FormClosing += (sender, e) => { e.Cancel = true; };
        }
        var timer = new Timer();
        timer.Interval = 45000;
        timer.Tick += (sender, e) => form.Close();
        timer.Start();
        Application.Run(form);
    }
}
