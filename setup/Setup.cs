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
 ProgressBar progress;
 bool running,update;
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
  update=Core.Installed;
  Text=Core.Product+"   •   "+Core.Version;Icon=Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location);
  AutoScaleMode=AutoScaleMode.Dpi;AutoScaleDimensions=new SizeF(96,96);ClientSize=new Size(624,439);
  StartPosition=FormStartPosition.CenterScreen;MaximizeBox=false;FormBorderStyle=FormBorderStyle.FixedSingle;
  BackColor=bg;ForeColor=ink;
  Controls.Add(new PictureBox{Image=Icon.ToBitmap(),SizeMode=PictureBoxSizeMode.Zoom,Bounds=new Rectangle(30,25,46,46)});
  TextAt(88,24,380,30,Core.Product,15,ink,true);
  TextAt(90,54,390,24,"GPiason    /    Premiere 26+    /    Windows x64",9,muted,false);
  step=TextAt(474,34,120,29,"5.1.0",10,mint,true);step.TextAlign=ContentAlignment.MiddleRight;
  Controls.Add(new Panel{Bounds=new Rectangle(32,88,560,1),BackColor=Color.FromArgb(57,63,70)});
  title=TextAt(30,108,565,51,"",19,ink,true);
  copy=TextAt(32,164,560,101,"",11,ink,false);
  small=TextAt(32,267,560,83,"",10,muted,false);
  progress=new ProgressBar{Bounds=new Rectangle(32,284,560,9),Visible=false};Controls.Add(progress);
  back=ActionAt(294,"Cancelar",false);next=ActionAt(448,"Avançar",true);AcceptButton=next;
  back.Click+=(o,e)=>{if(page==1)ShowPage(0);else Close();};
  next.Click+=(o,e)=>{if(page==0&&remove)ShowPage(1);else if(page<2)Start();else if(page==2)Close();};
  FormClosing+=(o,e)=>{if(running)e.Cancel=true;};
  ShowPage(0);
 }
 void ShowPage(int p){
  page=p;progress.Visible=false;small.Visible=true;
  back.Visible=true;back.Enabled=true;back.Text=p==0?"Cancelar":"Voltar";
  next.Enabled=true;
  if(p==0){
   title.Text=remove?"Remover o MultiCam Switch?":update?"Atualização disponível":"Tudo pronto para começar";
   copy.Text=remove?"O painel deste perfil e os componentes compartilhados do MultiCam Switch serão removidos. Isso afeta outros usuários da máquina.":"Feche o Premiere, o Media Encoder e o After Effects. O FFmpeg será verificado. O Windows pedirá permissão de administrador.";
   small.Text=remove?"Os projetos, as referências .gpc, os proxies e os backups serão mantidos. As câmeras .gpc ficarão offline sem o leitor.":"Reserve 1 GB livre. O instalador baixa e verifica o FFmpeg 9.0.2 de Gyan (258 MB) se necessário. Seus ajustes serão mantidos.";
   next.Text=remove?"Avançar":update?"Atualizar":"Instalar";
  }else{
   title.Text=remove?"Confirmar remoção":update?"Atualizar para a versão 5.1.0":"Confirmar instalação";
   copy.Text=remove?"O Windows solicitará permissão de administrador para remover os componentes compartilhados.":"Painel para a conta atual e leitor para o computador. O Windows solicitará permissão de administrador. Reserve 1 GB livre.";
   small.Text=remove?"Se preferir continuar usando o plugin, clique em Voltar e depois em Cancelar.":Core.Home+"\nFFmpeg 9.0.2 • Gyan • GPL v3. Licença e informações da compilação incluídas na pasta bin.";
   next.Text=remove?"Desinstalar":update?"Atualizar":"Instalar";
  }
 }
 async void Start(){
  if(running)return;
  running=true;
  back.Enabled=next.Enabled=false;small.Visible=false;progress.Visible=true;
  title.Text=remove?"Removendo componentes":"Preparando o MultiCam Switch";
  try{
   await Task.Run(()=>Core.Run(remove,(n,s)=>Invoke(new Action(()=>{progress.Value=n;copy.Text=s;}))));
   page=2;title.Text=remove?"Remoção concluída":"MultiCam Switch instalado";
   copy.Text=remove?"As mídias e as configurações foram mantidas. Alguns arquivos em uso podem permanecer até reiniciar o Windows.":"Abra o Premiere e acesse Janela → Extensões → MultiCam Switch. Selecione um trecho na timeline para começar.";
   next.Text="Concluir";next.Enabled=true;back.Visible=false;
  }catch(Exception e){
   ShowPage(remove?1:0);MessageBox.Show(this,e.Message,"Não foi possível concluir",MessageBoxButtons.OK,MessageBoxIcon.Warning);
  }finally{running=false;}
 }
 [STAThread] static int Main(string[] args){
  try{
   if((args.Length==1||(!remove&&args.Length==2))&&args[0]==(remove?"/remove-machine":"/install-machine")){
    Core.Machine(remove,args.Length==2?args[1]:null);return 0;
   }
   bool wait=!remove&&args.Length==1&&args[0]=="/wait";
   if(!wait&&args.Length!=0)return 2;
   using(var guard=new Mutex(false,"Local\\GPiason.MultiCamSwitch.Setup")){
    if(!guard.WaitOne(0))return 3;
    try{
     Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
     var form=new Setup();
     if(wait){
      var timer=new System.Windows.Forms.Timer{Interval=1200};
      form.next.Enabled=false;
      form.title.Text="Aguardando o fechamento";
      form.copy.Text="Salve seus projetos e feche o Premiere, o Media Encoder e o After Effects. Depois, clique em Atualizar.";
      timer.Tick+=(o,e)=>{
       try{Core.Closed();}catch(IOException){return;}
       timer.Stop();form.ShowPage(0);
      };
      form.FormClosed+=(o,e)=>timer.Dispose();
      timer.Start();
     }
     Application.Run(form);return 0;
    }finally{guard.ReleaseMutex();}
   }
  }catch(Exception e){MessageBox.Show(e.Message,"MultiCam Switch",MessageBoxButtons.OK,MessageBoxIcon.Error);return 1;}
 }
}
