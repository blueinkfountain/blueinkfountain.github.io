// 모든 쌍의 최단 측지선과 그다음 측지선. 경로를 마디로 나눠 표면 위에서 줄인다.
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include <omp.h>
typedef struct{double x,y,z;}V3;
static V3 S(V3 a,V3 b){return(V3){a.x-b.x,a.y-b.y,a.z-b.z};} static V3 A(V3 a,V3 b){return(V3){a.x+b.x,a.y+b.y,a.z+b.z};}
static V3 M(V3 a,double s){return(V3){a.x*s,a.y*s,a.z*s};} static double D(V3 a,V3 b){return a.x*b.x+a.y*b.y+a.z*b.z;}
static V3 C(V3 a,V3 b){return(V3){a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};} static double N(V3 a){return sqrt(D(a,a));} static V3 U(V3 a){return M(a,1/N(a));}
static int torus=0; static double R=.36,r=.17,c0=.44,k0=.06;
static double Fg(V3 p,V3*g){
  if(torus){double q=hypot(p.x,p.y),d=hypot(q-R,p.z);*g=(V3){(q-R)/d*p.x/q,(q-R)/d*p.y/q,p.z/d};return d-r;}
  double d[2];V3 h[2];for(int i=0;i<2;i++){double z=p.z+(i?c0:-c0),q=sqrt(p.x*p.x+z*z+1e-12),e=q-R;d[i]=sqrt(e*e+p.y*p.y+1e-12);h[i]=(V3){e/d[i]*p.x/q,p.y/d[i],e/d[i]*z/q};}
  double m=fmin(d[0],d[1]),a=exp(-(d[0]-m)/k0),b=exp(-(d[1]-m)/k0),s=a+b;*g=A(M(h[0],a/s),M(h[1],b/s));return m-k0*log(s)-r;}
static V3 proj(V3 p){for(int i=0;i<4;i++){V3 g;double f=Fg(p,&g);p=S(p,M(g,f/D(g,g)));if(fabs(f)<1e-10)break;}return p;}
static V3 nor(V3 p){V3 g;Fg(p,&g);return U(g);}
#define MX 48
typedef struct{V3 p[MX+1];double L;}Path;
// 경로 q(점 m+1개)를 MX마디로 다시 나누고 줄인다
static void relax(V3*q,int m,Path*o){
  int n=6;V3 a[MX+1],b[MX+1];double cum[2048];cum[0]=0;for(int i=1;i<=m;i++)cum[i]=cum[i-1]+N(S(q[i],q[i-1]));
  for(int i=0,j=0;i<=n;i++){double s=cum[m]*i/n;while(j<m-1&&cum[j+1]<s)j++;double t=(s-cum[j])/(cum[j+1]-cum[j]+1e-15);a[i]=A(q[j],M(S(q[j+1],q[j]),t));if(i&&i<n)a[i]=proj(a[i]);}
  a[0]=q[0];a[n]=q[m];
  for(;;){double w=2/(1+sin(M_PI/n));w=1+(w-1)*.9;
    for(int it=0;it<400;it++){double mv=0;for(int i=1;i<n;i++){V3 t=M(A(a[i-1],a[i+1]),.5),v=S(t,a[i]);V3 z=proj(A(a[i],M(v,it<n?1:w)));double e=N(S(z,a[i]));if(e>mv)mv=e;a[i]=z;}if(mv<(n==MX?1e-7:1e-5))break;}
    if(n==MX)break;for(int i=0;i<=n;i++)b[2*i]=a[i];for(int i=0;i<n;i++)b[2*i+1]=proj(M(A(a[i],a[i+1]),.5));n*=2;memcpy(a,b,sizeof(V3)*(n+1));}
  o->L=0;V3 pn=nor(a[0]);for(int i=0;i<=n;i++){o->p[i]=a[i];if(i){V3 u=nor(a[i]);double ch=N(S(a[i],a[i-1])),tn=D(U(S(a[i],a[i-1])),pn),h=asin(fmin(1,fabs(tn)));o->L+=ch*(h>1e-6?h/sin(h):1);pn=u;}}}
static V3 rot(V3 v,V3 n,V3 m){double c=D(n,m);V3 s=A(n,m);return S(v,M(s,D(m,v)/(1+c)));} // n에 수직인 v를 m에 수직으로 (최소 회전)
static V3 carry(Path*q,V3 v,int back){int n=MX;for(int i=0;i<n;i++){V3 a=q->p[back?n-i:i],b=q->p[back?n-i-1:i+1];v=rot(v,nor(a),nor(b));}return v;}
// 후보들 가운데 가장 짧은 것과 그다음(다른 경로)
static double best(Path*c,int k,Path*o){int b=0;for(int i=1;i<k;i++)if(c[i].L<c[b].L)b=i;double L2=9;for(int i=0;i<k;i++){double far=0;for(int j=6;j<MX;j+=6){double e=N(S(c[i].p[j],c[b].p[j]));if(e>far)far=e;}if(far>.03&&c[i].L<L2)L2=c[i].L;}*o=c[b];return L2-c[b].L;}
static void out(FILE*f,double*v,int n){fwrite(v,8,n,f);}
int main(int ac,char**av){
  if(!strcmp(av[1],"torus")){torus=1;R=.66;r=.34;int NT=atoi(av[2]),NP=NT;/* θi∈[0,π] NT/2+1, θj∈[0,2π) NT, φ∈[0,π] NP/2+1 */
    int a=NT/2+1,b=NT,c=NP/2+1;double*T=calloc(4L*a*b*c,8);
    #pragma omp parallel for collapse(2) schedule(dynamic)
    for(int i=0;i<a;i++)for(int j=0;j<b;j++)for(int k=0;k<c;k++){double t0=2*M_PI*i/NT,t1=2*M_PI*j/NT,p1=2*M_PI*k/NP;double*o=T+4L*((i*b+j)*c+k);
      double dt=t1-t0;if(dt>M_PI)dt-=2*M_PI;if(dt<-M_PI)dt+=2*M_PI;
      if(fabs(dt)<1e-9&&k==0){o[0]=0;o[1]=9;continue;}
      Path pc[27],bst;int nc=0;for(int u=-1;u<=1;u++)for(int w=-1;w<=1;w++)for(int bp=-1;bp<=1;bp++){V3 q[25];double A1=dt+2*M_PI*u,B1=p1+2*M_PI*w;if(fabs(A1)>3.3*M_PI/2+1||fabs(B1)>M_PI+1.6)continue;
        for(int s=0;s<=24;s++){double t=t0+A1*s/24+.5*bp*sin(M_PI*s/24),p=B1*s/24,qq=R+r*cos(t);q[s]=(V3){qq*cos(p),qq*sin(p),r*sin(t)};}relax(q,24,&pc[nc++]);}
      double gap=best(pc,nc,&bst);V3 e1b={-sin(t1)*cos(p1),-sin(t1)*sin(p1),cos(t1)},w=carry(&bst,e1b,1),e1={-sin(t0),0,cos(t0)},e2={0,1,0};
      V3 dir=U(S(bst.p[1],bst.p[0]));o[0]=bst.L;o[1]=gap;o[2]=atan2(D(w,e2),D(w,e1));o[3]=atan2(D(dir,e2),D(dir,e1));}
    FILE*f=fopen(av[3],"wb");out(f,T,4*a*b*c);fclose(f);return 0;}
  FILE*f=fopen(av[1],"r");int n,m,rp;if(fscanf(f,"%d %d %d",&n,&m,&rp)!=3)return 1;V3*v=malloc(n*sizeof(V3));for(int i=0;i<n;i++)if(fscanf(f,"%lf %lf %lf",&v[i].x,&v[i].y,&v[i].z)!=3)return 1;
  double*W=malloc(8L*n*n);int*pr=malloc(4L*n*n);
  // 가까운 점끼리 이은 그래프에서 최단 거리(씨앗)
  double h=sqrt(4.45/n),rad=3.2*h;int(*nb)[80]=malloc(n*sizeof*nb),*nn=calloc(n,4);double(*nl)[80]=malloc(n*sizeof*nl);
  for(int i=0;i<n;i++)for(int j=0;j<n;j++)if(i!=j&&N(S(v[i],v[j]))<rad&&D(nor(v[i]),nor(v[j]))>-.2&&nn[i]<80){nb[i][nn[i]]=j;nl[i][nn[i]++]=N(S(v[i],v[j]));}
  #pragma omp parallel for schedule(dynamic)
  for(int s=0;s<n;s++){double*d=W+(long)s*n;int*p=pr+(long)s*n;char*dn=calloc(n,1);for(int i=0;i<n;i++)d[i]=1e9,p[i]=-1;d[s]=0;for(;;){int u=-1;for(int i=0;i<n;i++)if(!dn[i]&&(u<0||d[i]<d[u]))u=i;if(u<0||d[u]>1e8)break;dn[u]=1;for(int e=0;e<nn[u];e++){int w=nb[u][e];if(d[u]+nl[u][e]<d[w])d[w]=d[u]+nl[u][e],p[w]=u;}}free(dn);}
  double*T=calloc(5L*rp*n,8);V3*e1=malloc(n*sizeof(V3));
  for(int i=0;i<n;i++){int o=i%rp;V3 nn0=nor(v[o]),t={.31,.77,.55};t=U(S(t,M(nn0,D(t,nn0))));int g=i/rp;t.x*=(g&4)?-1:1;t.y*=(g&2)?-1:1;t.z*=(g&1)?-1:1;e1[i]=t;}
  #pragma omp parallel for schedule(dynamic)
  for(int a=0;a<rp;a++)for(int b=0;b<n;b++){double*o=T+5L*((long)a*n+b);if(a==b){o[1]=9;continue;}
    double*da=W+(long)a*n,*db=W+(long)b*n;int cand[400],nc=0;double e0=da[b];
    for(int q=0;q<n;q++){double e=da[q]+db[q];if(e>e0+1.0||fabs(da[q]-db[q])>1.6*h)continue;int ok=1;for(int s=0;s<nn[q]&&ok;s++){int w=nb[q][s];if(fabs(da[w]-db[w])<=1.6*h&&da[w]+db[w]<e-1e-12&&nl[q][s]<2.2*h)ok=0;}if(ok&&nc<400)cand[nc++]=q;}
    for(int i=0;i<nc;i++)for(int j=i+1;j<nc;j++)if(da[cand[j]]+db[cand[j]]<da[cand[i]]+db[cand[i]]){int t=cand[i];cand[i]=cand[j];cand[j]=t;}
    if(nc>12)nc=12;Path pc[13],bst;int np=0;for(int i=-1;i<nc;i++){int q=i<0?b:cand[i];V3 pt[2048];int L=0,st[1024],ns=0;for(int u=q;u!=-1;u=pr[(long)a*n+u])st[ns++]=u;while(ns)pt[L++]=v[st[--ns]];if(i>=0)for(int u=pr[(long)b*n+q];u!=-1;u=pr[(long)b*n+u])pt[L++]=v[u];relax(pt,L-1,&pc[np++]);}
    double gap=best(pc,np,&bst);V3 na=nor(v[a]),f1=e1[a],f2=C(na,f1),w=carry(&bst,e1[b],1),dir=U(S(bst.p[1],bst.p[0]));
    o[0]=bst.L;o[1]=gap;o[2]=atan2(D(w,f2),D(w,f1));o[3]=atan2(D(dir,f2),D(dir,f1));
    V3 bd=U(S(bst.p[MX-1],bst.p[MX])),nb0=nor(v[b]),h2=C(nb0,e1[b]);int gb=b/rp;double sg=((gb&1)+((gb>>1)&1)+((gb>>2)&1))&1?-1:1;o[4]=atan2(sg*D(bd,h2),D(bd,e1[b]));}
  int fix=0;double mg=0;
  for(int a=0;a<rp;a++)for(int b=0;b<n;b++){int g=b/rp,b0=b%rp,a2=g*rp+a;if(b0<a)continue;if(a==b)continue;double*p=T+5L*((long)a*n+b),*q=T+5L*((long)b0*n+a2);if(p==q)continue;
    double sg=((g&1)+((g>>1)&1)+((g>>2)&1))&1?-1:1,Lp=p[0],Lq=q[0],l2=fmin(Lp+p[1],Lq+q[1]);if(fabs(Lp-Lq)>1e-3){l2=fmin(l2,fmax(Lp,Lq));fix++;}
    double*u=Lp<=Lq?p:q,*w=Lp<=Lq?q:p,cc=cos(u[2]),ss=-sg*sin(u[2]);double L=fmin(Lp,Lq);if(fabs(p[1]-q[1])>.02)mg++;
    u[0]=w[0]=L;u[1]=w[1]=fmax(0,l2-L);w[2]=atan2(ss,cc);w[3]=u[4];w[4]=u[3];}
  printf("pairs with another shortest path: %d, gap mismatch %g of %d\n",fix,mg,rp*n/2);
  f=fopen(av[2],"wb");out(f,T,5*rp*n);out(f,(double*)e1,3*n);fclose(f);return 0;}
