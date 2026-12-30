using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using System.Threading.Tasks;
using System.Reflection;
using System.Threading;

class Setup:Form {
 #if REMOVE
 static readonly bool remove=true;
 #else
 static readonly bool remove=false;
 #endif
 static Color bg=Color.FromArgb(25,28,33),ink=Color.FromArgb(240,243,246),mint=Color.FromArgb(114,230,198),muted=Color.FromArgb(181,192,200);
 Label title,copy,small,step;
 Button next,back;
 CheckBox allow;
 ProgressBar progress;
 bool running,update,need;
 int page=0;
 Label TextAt(int x,int y,int w,int h,string value,float size,Color c,bool bold){
  var t=new Label{Text=value,Location=new Point(x,y),Size=new Size(w,h),ForeColor=c,Font=new Font("Segoe UI",size,bold?FontStyle.Bold:FontStyle.Regular),UseMnemonic=false};
  Controls.Add(t);return t;
 }
 Button ActionAt(int x,string name,bool primary){
  var b=new Button{Text=name,Bounds=new Rectangle(x,371,143,40),FlatStyle=FlatStyle.Flat,Cursor=Cursors.Hand,Font=new Font("Segoe UI",10,FontStyle.Bold),
    BackColor=primary?mint:Color.FromArgb(49,53,60),ForeColor=primary?bg:ink};
  b.FlatAppearance.BorderSize=0;Controls.Add(b);return b;
 }
 public Setup(){
  update=Core.Installed;need=!remove&&!Core.DebugOn();
  Text=Core.Product+"   •   "+Core.Version;Icon=Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location);
  AutoScaleMode=AutoScaleMode.Dpi;AutoScaleDimensions=new SizeF(96,96);ClientSize=new Size(624,439);
  StartPosition=FormStartPosition.CenterScreen;MaximizeBox=false;FormBorderStyle=FormBorderStyle.FixedSingle;
  BackColor=bg;ForeColor=ink;
  Controls.Add(new PictureBox{Image=Icon.ToBitmap(),SizeMode=PictureBoxSizeMode.Zoom,Bounds=new Rectangle(30,25,46,46)});
  TextAt(88,24,380,30,Core.Product,15,ink,true);
  TextAt(90,54,390,24,"GPiason    /    Premiere 26+    /    Windows x64",9,muted,false);
  step=TextAt(474,34,120,29,"4.5.0   BETA",10,mint,true);step.TextAlign=ContentAlignment.MiddleRight;
  Controls.Add(new Panel{Bounds=new Rectangle(32,88,560,1),BackColor=Color.FromArgb(57,63,70)});
  title=TextAt(30,108,565,51,"",19,ink,true);
  copy=TextAt(32,164,560,101,"",11,ink,false);
  small=TextAt(32,267,560,83,"",10,muted,false);
  allow=new CheckBox{Bounds=new Rectangle(32,255,561,94),Font=new Font("Segoe UI",10),ForeColor=ink,Visible=false,Text="Permitir extensões sem assinatura no CEP 12 deste perfil. Isso também permite que outros painéis CEP 12 sem assinatura sejam carregados. Ative apenas se confiar nas extensões instaladas."};
  Controls.Add(allow);
  progress=new ProgressBar{Bounds=new Rectangle(32,284,560,9),Visible=false};Controls.Add(progress);
  back=ActionAt(294,"Cancelar",false);next=ActionAt(448,"Avançar",true);AcceptButton=next;
  back.Click+=(o,e)=>{if(page==1)ShowPage(0);else Close();};
  allow.CheckedChanged+=(o,e)=>next.Enabled=!need||page!=1||allow.Checked;
  next.Click+=(o,e)=>{if(page==0)ShowPage(1);else if(page==1)Start();else if(page==2)Close();};
  FormClosing+=(o,e)=>{if(running)e.Cancel=true;};
  ShowPage(0);
 }
 void ShowPage(int p){
  page=p;progress.Visible=false;allow.Visible=p==1&&need;small.Visible=!allow.Visible;
  back.Visible=true;back.Enabled=true;back.Text=p==0?"Cancelar":"Voltar";
  next.Enabled=!allow.Visible||allow.Checked;
  if(p==0){
   title.Text=remove?"Remover o MultiCam Switch?":update?"Atualização disponível":"Tudo pronto para começar";
   copy.Text=remove?"O painel deste perfil e os componentes compartilhados do MultiCam Switch serão removidos. Isso afeta outros usuários da máquina.":"O instalador inclui o painel, o leitor de câmeras, os atalhos e cópias próprias do FFmpeg e do FFprobe. Nenhum download adicional é necessário.";
   small.Text=remove?"Os projetos, as referências .gpc, os proxies e os backups serão mantidos. As câmeras .gpc ficarão offline sem o leitor.":"Feche Premiere, Media Encoder e After Effects. Seus atalhos, nomes de câmera, projetos e proxies serão mantidos.";
   next.Text="Avançar";
  }else{
   title.Text=remove?"Confirmar remoção":update?"Atualizar para a versão 4.5.0":"Confirmar instalação";
   copy.Text=remove?"O Windows solicitará permissão de administrador para remover os componentes compartilhados.":"Painel para a conta atual e leitor para o computador. O Windows solicitará permissão de administrador. Reserve 550 MB livres.";
   small.Text=remove?"Se preferir continuar usando o plugin, clique em Voltar e depois em Cancelar.":Core.Home+"\nFFmpeg 9.0.2 • Gyan • GPL v3. Licença e informações da compilação incluídas na pasta bin.";
   next.Text=remove?"Desinstalar":update?"Atualizar":"Instalar";
  }
 }
 async void Start(){
  if(running)return;
  running=true;bool enable=allow.Checked;
  back.Enabled=next.Enabled=false;small.Visible=allow.Visible=false;progress.Visible=true;
  title.Text=remove?"Removendo componentes":"Preparando o MultiCam Switch";
  try{
   await Task.Run(()=>Core.Run(remove,enable,(n,s)=>Invoke(new Action(()=>{progress.Value=n;copy.Text=s;}))));
   page=2;title.Text=remove?"Remoção concluída":"MultiCam Switch instalado";
   copy.Text=remove?"As mídias e as configurações foram mantidas. Alguns arquivos em uso podem permanecer até reiniciar o Windows.":"Abra o Premiere e acesse Janela → Extensões → MultiCam Switch. Selecione um trecho na timeline para começar.";
   next.Text="Concluir";next.Enabled=true;back.Visible=false;
  }catch(Exception e){
   ShowPage(1);MessageBox.Show(this,e.Message,"Não foi possível concluir",MessageBoxButtons.OK,MessageBoxIcon.Warning);
  }finally{running=false;}
 }
 [STAThread] static int Main(string[] args){
  try{
   if(args.Length==1&&args[0]==(remove?"/remove-machine":"/install-machine")){
    Core.Machine(remove);return 0;
   }
   if(args.Length!=0)return 2;
   using(var guard=new Mutex(false,"Local\\GPiason.MultiCamSwitch.Setup")){
    if(!guard.WaitOne(0))return 3;
    try{
     Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
     Application.Run(new Setup());return 0;
    }finally{guard.ReleaseMutex();}
   }
  }catch(Exception e){MessageBox.Show(e.Message,"MultiCam Switch",MessageBoxButtons.OK,MessageBoxIcon.Error);return 1;}
 }
}
