using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace MinaDesk {
    internal sealed class SmartSetupTheme {
        internal readonly Color Page, Sidebar, Card, Ink, Muted, Accent, AccentInk, Border, Warning;
        internal SmartSetupTheme(string name) {
            bool neon=name=="neon";
            Page=ColorTranslator.FromHtml(neon?"#081626":"#14382f");
            Sidebar=ColorTranslator.FromHtml(neon?"#102840":"#183b32");
            Card=ColorTranslator.FromHtml(neon?"#16314b":"#21483a");
            Ink=ColorTranslator.FromHtml(neon?"#eef7ff":"#f5f2de");
            Muted=ColorTranslator.FromHtml(neon?"#aac9de":"#b5cdbb");
            Accent=ColorTranslator.FromHtml(neon?"#83d8ff":"#b8f392");
            AccentInk=ColorTranslator.FromHtml(neon?"#102840":"#173d2a");
            Border=ColorTranslator.FromHtml(neon?"#477597":"#52745d");
            Warning=ColorTranslator.FromHtml("#ffd46b");
        }

        internal void StyleForm(Form form, Form owner) {
            form.BackColor=Page;
            form.ForeColor=Ink;
            form.Font=SystemFonts.MessageBoxFont;
            if(owner!=null)form.Icon=owner.Icon;
            form.HandleCreated+=(s,e)=> {
                int dark=1, caption=ColorTranslator.ToWin32(Sidebar), text=ColorTranslator.ToWin32(Ink);
                DwmSetWindowAttribute(form.Handle,20,ref dark,4);
                DwmSetWindowAttribute(form.Handle,35,ref caption,4);
                DwmSetWindowAttribute(form.Handle,36,ref text,4);
            };
        }
        [DllImport("dwmapi.dll")]
        static extern int DwmSetWindowAttribute(IntPtr handle,int attribute,ref int value,int size);

        internal Label Text(string text, bool heading=false, int width=465) {
            return new Label { Text=text, AutoSize=true, MaximumSize=new Size(width,0),
                ForeColor=heading?Ink:Muted, Margin=new Padding(0,3,0,5),
                Font=heading?new Font(SystemFonts.MessageBoxFont.FontFamily,12,FontStyle.Bold):SystemFonts.MessageBoxFont };
        }

        internal Button Button(string text, bool primary=false) {
            var button=new Button { Text=text, AutoSize=true, FlatStyle=FlatStyle.Flat, BackColor=Card, ForeColor=Ink,
                UseVisualStyleBackColor=false, MinimumSize=new Size(70,32), Padding=new Padding(8,1,8,1), Margin=new Padding(0,2,8,2) };
            button.FlatAppearance.BorderColor=Border;
            Highlight(button,primary);
            return button;
        }

        internal void Highlight(Button button, bool selected) {
            button.BackColor=selected?Accent:Card;
            button.ForeColor=selected?AccentInk:Ink;
            button.FlatAppearance.BorderColor=selected?Accent:Border;
        }

        internal TextBox Input(string name, string value, bool secret=false) {
            return new TextBox { AccessibleName=name, Text=value??"", UseSystemPasswordChar=secret,
                Dock=DockStyle.Top, BackColor=Page, ForeColor=Ink, BorderStyle=BorderStyle.FixedSingle, Margin=new Padding(0,0,0,5) };
        }

        internal CheckBox Check(string text, bool value=false) {
            return new CheckBox { Text=text, Checked=value, AutoSize=true, ForeColor=Ink, Margin=new Padding(0,4,0,6) };
        }

        internal static TableLayoutPanel Stack() {
            var layout=new TableLayoutPanel { Dock=DockStyle.Top, AutoSize=true, AutoSizeMode=AutoSizeMode.GrowAndShrink,
                ColumnCount=1, RowCount=0, Margin=new Padding(0), Padding=new Padding(0) };
            layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,100));
            return layout;
        }

        internal static FlowLayoutPanel Row() {
            return new FlowLayoutPanel { AutoSize=true, AutoSizeMode=AutoSizeMode.GrowAndShrink, Dock=DockStyle.Top,
                WrapContents=true, Margin=new Padding(0,0,0,7) };
        }

        internal static void Add(TableLayoutPanel stack, Control control) {
            int row=stack.RowCount++;
            stack.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            stack.Controls.Add(control,0,row);
        }

        internal TableLayoutPanel Section(string title) {
            var section=Stack();
            section.BackColor=Card;section.Padding=new Padding(13,9,13,10);section.Margin=new Padding(0,0,0,9);
            Add(section,Text(title,true));
            return section;
        }
    }
}
