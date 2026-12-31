// Casual Hub • Vasyan. Stateless canvas renderer, time in seconds.
(() => {
const cycles={sit:4,walk:1,run:.6,sleep:4,eat:1.5,drink:1,wash:2,knead:1.2,angry:2,hiss:1.5,wet:2,jump:1,fall:1,hang:2,dig:1,blink:1,yawn:2,sneeze:1,purr:2,scared:1,loaf:3,stalk:1.6,wiggle:1,play:1.5,stretch:2,scratch:1,edge:2,grab:2}
const coats={
classic:['fff8ec','c6afa8','ff9025','453b40','99cc35'],
ginger:['ffbf63','bd5721','db5a12','bd4f14','94bc38'],
black:['484759','131422','302c3a','252333','ffbf30'],
white:['ffffff','c4cbd8','f6f7ff','e9edf3','62befa'],
tabby:['d9dbe2','75798b','666977','454956','abc442'],
btabby:['e2b37e','905433','854321','532e22','94cd45'],
siamese:['fff0cd','bf977e','644239','382833','4dbafa'],
calico:['fff8ef','c4b3aa','373038','f78729','adcb35'],
ghost:['f0f8ff','9ab3ed','c4d8ff','abc9fa','5688f8'],
choco:['b87b57','563222','84482b','562d22','ffcc55'],
smoke:['a1adbe','545f71','788496','596374','ffd375'],
peach:['ffe1b8','de9271','ffac75','db8456','8ace89'],
neon:['515783','222644','ff6189','44d6d1','e3ffff']}
const outfits=['none','bow','scarf','glasses','hat','headphones','crown']
function draw(c,seconds=0,pose='sit',skin='classic',wear='none',flip=false){
const {sin,cos,PI,max,min}=Math, T=2*PI,u=((seconds/(cycles[pose]||1))%1+1)%1,t=T*u,S=sin(t),C=cos(t), is=(...p)=>p.includes(pose),pulse=x=>max(0,1-Math.abs(u-x)*10)
const [base,shade,a,b,eye]=(coats[skin]||coats.classic).map(x=>'#'+x),ink=skin=='ghost'?'#5471a3':'#241e28', stripe=['ginger','tabby','btabby'].includes(skin),siam=skin==='siamese',dark=['black','neon'].includes(skin)
c.save();c.scale(c.canvas.width/360,c.canvas.height/300)
c.translate(180,150);c.scale(.93,.93);c.translate(-180,-150);if(skin==='ghost')c.globalAlpha=.8; if(flip){c.translate(360,0);c.scale(-1,1)}
c.lineCap=c.lineJoin='round'
const end=()=>c.restore(),at=(x,y,r=0,s=1,sy=s)=>{c.save();c.translate(x,y);c.rotate(r);c.scale(s,sy)}
function brush(x,y,X,Y,...colors){let g=c.createLinearGradient(x,y,X,Y);colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g}
function fill(col,st=ink,w=1.9){if(col){c.fillStyle=col;c.fill()}if(st){c.strokeStyle=st;c.lineWidth=w;c.stroke()}}
function oval(x,y,w,h,col,st,l,r=0){c.beginPath();c.ellipse(x,y,w,h,r,0,T);fill(col,st,l)}
function path(d,col,st=ink,l=1.9){let p=new Path2D(d);if(col){c.fillStyle=col;c.fill(p)}if(st){c.lineWidth=l;c.strokeStyle=st;c.stroke(p)}return p}
const line=(d,col=ink,w=1.8)=>path(d,null,col,w),fur=(y,h)=>brush(-20,y,10,h,base,base,shade),gold=()=>brush(-20,-86,15,-38,'#fff098','#ffb020','#b55110')
function mask(p,fn){c.save();c.clip(p);fn();end()}
let run=is('run'),moving=is('walk','run','stalk'),air=is('jump','fall','grab','hang'),sit=is('sit','blink','wet','angry','wash','purr','sneeze','yawn','scared'),sleep=is('sleep','loaf'),low=is('eat','drink','knead','dig','stretch','scratch','wiggle','play','edge'),mad=is('angry','hiss','dig','wet')
let jump=is('jump')?max(0,1-((u-.5)/.36)**2):0, compression=is('jump')?18*(pulse(.13)+pulse(.87)):0
let stretch=run?sin(t-.8):0, breath=2*S, bob=moving?(run?9:3)*cos(2*t):breath
let x=sit?179:air?175:sleep?183:170,y=sit?184:air?178: sleep?213:178
let neck=sit?-13:air?-42:sleep?-45:-58, hip=sit?23:air?31:sleep?28:49
let high=is('hiss')?-27:is('stalk')?26:0
let hy=sit?-66:air?-57:sleep?-8:low?23:-30,hx=sit?-21:air?-56:sleep?-52:-68,angle=0
if(is('hang','grab','fall')){hx=0;hy=-54;hip=6;neck=-9}
if(is('hang'))y=155+5*S
if(is('fall','grab'))y=151+6*S
if(is('jump')){y=197-73*jump+compression;hy=-41-10*jump;hx=-48;angle=jump*(u-.5)*1.35}
if(is('eat','drink')){hy=42+7*sin(3*t);hx=-80}
if(is('wash')){hx=-25+5*S;hy=-56+6*S}
if(is('hiss'))hy=-20+3*C
if(is('scared'))hy=-77+2*sin(5*t)
if(is('purr'))hy+=1.3*sin(10*t);if(is('wet'))hy=-47+3*sin(6*t)
if(is('sneeze'))hy+=25*pulse(.6)
if(is('stretch'))hy=17-20*C
if(is('edge'))hy=34+5*S
if(is('fall'))angle=.21*S
if(is('grab','hang'))angle=.08*S
if(is('stalk'))hy=-14
hip+=stretch*12;neck-=stretch*10;hx-=stretch*10
at(x,y,angle)
let gy=264-y,ry=high+bob,fy=ry+(low?26:0), rear=ry-(low?14:0)
if(air)fy=rear=0
if(sit)rear=22
if(sleep)rear=0
if(is('wiggle'))hip+=7*sin(3*t)
function tail(){
 let long=is('walk','run','jump','stalk','hiss','dig','wiggle'),down=is('hang','grab','fall')
 at(hip+10,rear+7)
 let p=down?[-14,39,31+10*S,111,62+15*S,78]:sleep?[95,39,15,67,-72,45+3*S]:sit?[123,66,114,-41+S*14,78,-28+16*S]:long?[54,-10,74,-86+24*S,111,-68+20*S]:[103,-23,76,-123+12*S,38,-96+15*S]
 if(run||is('jump'))p=[48,-9,73,-35+20*S,92,-22+17*S]
 if(is('hiss'))p=[63,-10,49,-94,84+6*S,-100]
 let d='M0 0C'+p.join(' '),w=is('hiss','scared')?39:27
 line(d,ink,w+4);line(d,b,w);at(-2,-4);line(d,'#ffffff20',w*.48);end()
 if(stripe)for(let v of [.48,.68,.86]){let k=1-v;let pos=i=>3*k*k*v*p[i]+3*k*v*v*p[i+2]+v**3*p[i+4];oval(pos(0),pos(1),11,12,'#25122455',null)}
 end()
}
if(!sleep)tail()
function paw(X,Y,r,pad=false,far=false){
 at(X,Y,r)
 oval(0,0,17,12,siam?b:far?shade:fur(-8,12))
 if(pad){oval(0,3,7,5,'#f39187',null);for(let i of [-1,0,1])oval(i*8,-4+Math.abs(i)*2,3,3.5,'#ffab9a',null)}
 else line('M-8 9Q-11 4 -8 0 M0 11Q-3 6 0 2',ink+'8a',1.2)
 end()
}
// Cubic silhouettes around shoulder, elbow, wrist and toes.
function limb(front,far){
 let h=front?neck:hip, k=front?fy:rear, X=h+(far?-13:11),Y=gy-(far?5:0),r=0,pad=false
 let phase=(u+(front?0:run?.49:.18)+(far?(run?.14:.5):0))%1
 let stance=run?.32:.6, q=(phase-stance)/(1-stance),lift=phase<stance?0:sin(PI*q)
 if(moving){let span=run?90:is('stalk')?31:50;X=h+span*(phase<stance?phase/stance-.5:.5-q);Y-=lift*(run?40:19);r=.45*lift;if(run){Y-=max(0,-S)*12; X+=(front?-1:1)*15*stretch}}
 if(sit){X=front?(far?-44:-6):(far?-57:50);Y=gy-(front?0:5);if(front&&!far&&is('wash')){X=-21-14*S;Y=-14-19*C;r=-.6}}
 if(sleep){X=front?(far?-71:-40):35;Y=gy-4}
 if(low&&front){X-=16;if(is('knead','dig','scratch','play')){let d=(far?-1:1)*sin(t*(is('scratch')?2:1));X-=is('knead')?d*3:d*17;Y-=max(0,d)*21}if(is('stretch','edge'))X-=25}
 if(is('jump')){X=h+(front?-1:1)*(9+40*jump)+(far?-10:8);Y=67-compression-jump*(front?87:35)+(far?-4:0);r=jump*(front?.48:-.5)}
 if(is('fall')){X=(far?-1:1)*(front?86:49);Y=(front?-16:72)+9*sin(t+(far?PI:0));pad=true;r=X*.005}
 if(is('hang','grab')){X=(far?-1:1)*(front?53:21)+6*S;Y=is('hang')&&front?-121-5*S:(front?53:94)+(far?1:-1)*8*C;pad=!front}
 if(sit&&!front){oval(X-3,Y-24,31,36,far?shade:fur(Y-54,Y+9));paw(X,Y,0,false,far);return}
 if(is('hang','fall','grab')){
 h=(far?-1:1)*(front?39:23);k=front?-12:19
 if(is('hang')&&front)X=(far?-1:1)*63-9*S
 if(is('fall')&&front)Y=-44+(far?1:-1)*12*C
 if(is('grab')&&front)X=(far?-1:1)*41+7*S
 }
 if(front&&is('knead','dig','scratch','play','stretch')){X-=18; k=33}
 let dx=X-h,dy=Y-k,L=Math.hypot(dx,dy)||1,nx=dy/L,ny=-dx/L
 let bend=(front?1:-1)*(moving?8+lift*12:sit?6:air?2:10)
 let jx=(h+X)/2+nx*bend,jy=(k+Y)/2+ny*bend
 let radius=front?19:23
 let d='M'+(h-radius*nx)+' '+(k-radius*ny)+' Q'+(jx-16*nx)+' '+(jy-16*ny)+' '+(X-12*nx)+' '+(Y-12*ny)+' L'+(X+12*nx)+' '+(Y+12*ny)+' Q'+(jx+16*nx)+' '+(jy+16*ny)+' '+(h+radius*nx)+' '+(k+radius*ny)
 let col=far?shade:brush(h-radius,k,h+radius,Y,base,base,shade)
 path(d+' Q'+(h+ny*radius*1.4)+' '+(k-nx*radius*1.4)+' '+(h-radius*nx)+' '+(k-radius*ny),col,null)
 path(d,null,ink,1.65)
 if(!front&&!far&&!sit&&!sleep)oval(h,k-2,21,17,b,null)
 if(siam)oval(X,Y-7,13,12,b,null)
 paw(X-3,Y,r,pad,far)
}
limb(false,true);limb(true,true)
at((neck+hip)/2,(fy+rear)/2,Math.atan2(rear-fy,hip-neck)*(!sit&&!air?.8:0),sit?.84:air?.83:sleep?1.12:1+stretch*.1,sit?1.35:air?1.23:sleep?.86:1+S*.034)
let body=path('M-82 0C-84 -47 -48 -57 3 -56C64 -61 89 -34 84 13C81 52 36 60 -8 58C-59 58 -83 41 -82 0Z',fur(-48,65))
mask(body,()=>{
 if(!siam){oval(1,-48,37,49,brush(-26,-54,24,-3,a,a+'da'),null,0,-.52);oval(71,1,34,51,b,null)}
 if(stripe)for(let i=-2;i<3;i++)path('M'+(i*24-10)+' -61q6 34 22 64q-7 -46 -2 -64Z',b,null)
 oval(-24,25,54,48,'#ffffff1a',null)
})
end()
limb(false,false)
if(!is('wash'))limb(true,false)
if(sleep)tail()
let tilt=is('wash')?-.21+.2*S:is('wet')?.095*sin(6*t):is('sneeze')?.27*pulse(.6):sleep?-.18:mad?-.04:.055*C
at(hx,hy+(air?0:bob),tilt)
if(wear==='scarf'){
 at(0,0,0,1,is('eat','drink')?.77:1)
 path('M-48 26Q0 50 48 26L44 51Q0 67 -50 47Z',brush(-30,22,13,56,'#ff9632','#e4553f','#9b202c'))
 path('M24 41Q40 45 51 76L31 80L15 45Z','#e4553f')
 line('M30 69L46 65','#ffb020',4)
 end()
}
function ear(sign,color){
 at(36*sign,-23,sign*(mad?.86:.035+.24*pulse(sign<0?.31:.77)),sign,1)
 path('M-28 -6Q-15 -32 7 -45Q19 -51 18 -15L16 13Z',brush(-6,-46,9,4,color,color,shade))
 path('M-15 -12Q0 -34 10 -38L11 -2Z',brush(5,-31,0,-7,'#a65758','#ffb498'),ink+'91',1)
 end()
}
ear(-1,a);ear(1,skin==='calico'||stripe?a:b)
let face=path('M-63 7C-62 -21 -39 -42 -3 -42C35 -44 57 -27 63 3Q72 18 58 29C35 51 -31 52 -54 32Q-70 23 -63 7Z',fur(-32,48))
mask(face,()=>{
 if(siam)oval(-7,-2,53,38,brush(0,-35,0,37,a,b,a),null)
 else{
 path('M-75 10Q-48 0 -33 8Q-22 12 -13 1L-6 -24L-2 -50H-72Z',brush(-55,-39,-24,12,a,a,skin==='classic'?'#e96815':a),null)
 path('M3 -48Q-1 -29 4 -12Q0 7 18 10Q43 10 64 24L73 -45Z',skin==='calico'||stripe?a:b,null)
 }
 if(stripe)for(let i of [-1,0,1])path('M'+(i*14-5)+' -48q-3 15 6 26l7 -26Z',b,null)
 oval(-28,-27,36,11,'#ffffff16',null,0,-.29)
})
let closed=is('sleep','sleeping','purr','knead','sneeze','yawn','eat','drink')||pulse(.53)>.74
let wide=is('fall','scared','jump'),blink=1-min(1,pulse(.53)*1.3)
at(-6,0)
for(let sign of [-1,1]){
 at(sign*26,-2,0,sign,1)
 if(closed){line('M-16 0Q0 10 17 -2',ink,3)}
 else {
 let h=wide?15:(mad?10:8)*blink, r=mad?-0.4:0.16
 at(0,0,r)
 const d='M-17 '+(-h*.62)+'Q0 '+(-h*(wide?1.7:.85))+' 17 '+(-h*.85)+'C13 '+(h*1.65)+' -12 '+(h*1.6)+' -17 '+(-h*.62)+'Z'
 if(wide)oval(0,0,16,16,brush(0,-14,0,15,'#334414',eye),ink,2.3)
 else path(d,brush(0,-8,0,9,'#263218',eye,eye),ink,2.2)
 oval(-3,0,wide?8:4,wide?13:max(.1,h*.82),'#13131a',null)
 oval(-6,-h*.36,1.8,1.5,'#fff',null)
 if(!wide)line('M-18 '+(-h*.66)+'L19 '+(-h*.85),ink,3)
 end()
 }
 end()
}
let open=is('hiss','fall','yawn','sneeze'),tongue=is('wash','drink')
if(open){
 let h=is('yawn')?2+29*(1-C)/2:19+4*S
 at(0,17,0,1,h/24)
 path('M-17 -3Q0 -11 17 -3Q20 25 0 24Q-19 24 -17 -3','#5d1d27')
 oval(0,17,10,5,'#ff9085',null)
 path('M-14 -3L-10 7L-6 -4M6 -4L10 7L14 -3','#fff8ed',ink,1)
 end()
}
if(tongue){
 at(0,17,0,1,is('drink')?.55+.4*sin(4*t):.8+.46*S)
 path('M-10 0C-10 15 -7 26 0 26C10 27 11 13 9 0Z','#fa9088')
 line('M0 4L0 16','#be5d61',1.5);end()
}
let smile=mad?1:is('eat')?5+6*sin(6*t):10
line('M0 12Q-10 '+(14+smile)+' -19 14 M0 12Q11 '+(15+smile)+' 21 '+(mad?16:11),dark||siam?'#110e1c':ink,2)
path('M-8 6Q-8 2 0 2Q11 2 8 7L1 13Q0 14 -8 6',brush(-5,3,1,13,'#ffcfaa','#eb776c','#af4749'),ink,1.3)
for(let sign of [-1,1]){
 at(sign*37,15,0,sign,1)
 for(let i of [0,1]){let d='M0 '+(i*4)+'Q22 '+(i*6-5)+' 42 '+(i*14-2+2*S);line(d,'#fff6e9',2.6);line(d,ink,1.25)}
 end()
}
if(wear==='glasses'){for(let i of [-1,1]){oval(26*i,-1,21,18,'#80c3ff40',ink,4);line('M'+(26*i-13)+' -5l7 -7','#fff9',3)}line('M-5 -3Q0 -6 5 -3',ink,4)}
end()
if(wear==='crown'){
 path('M-25 -35L-33 -64L-14 -54L0 -77L14 -54L33 -64L25 -35Q0 -29 -25 -35Z',gold())
 oval(0,-48,6,7,'#e4553f');line('M-22 -40Q0 -36 23 -40','#fff191',3)
}
if(wear==='hat'){
 path('M-26 -40L-28 -70Q-3 -78 25 -70L26 -39Z',brush(-25,-60,22,-40,'#65728b','#20243a'))
 line('M-24 -49Q0 -44 25 -49','#e4553f',7);oval(0,-39,44,6,'#353856')
}
if(wear==='headphones'){
 line('M-60 8C-69 -78 68 -79 60 8',ink,12)
 line('M-60 8C-69 -78 68 -79 60 8','#3550e8',7)
 for(let i of [-1,1]){oval(i*60,5,12,24,'#22283b');oval(i*66,5,9,19,'#3550e8');oval(i*68,5,4,9,'#ffb020',null)}
}
if(wear==='bow'){
 at(0,47,.07*S)
 for(let i of [-1,1]){at(0,0,0,i,1);path('M0 0Q29 -27 24 0Q27 23 0 0',brush(5,-10,15,11,'#ff8975','#df3428','#9a1827'));end()}
 oval(0,0,8,8,'#ffb020');end()
}
end()
if(is('wash'))limb(true,false)

if(is('wet'))for(let i=0;i<5;i++){let f=(u*2+i*.21)%1;at(-76+i*31,-24+f*92,0,1-f*.5);path('M0 -7Q-9 5 0 6Q9 6 0 -7','#8bceff','#3675aa',1);end()}
end();end()
}
globalThis.HubVasyan={draw,cycles,skins:Object.keys(coats),outfits}
})()
