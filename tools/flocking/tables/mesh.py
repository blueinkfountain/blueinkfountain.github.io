# 8자 곡면(종수 2)의 대칭 격자: 꼭짓점은 세 좌표평면의 반사에 대해 닫혀 있고, 평면 위에는 없다.
import sys, numpy as np
from skimage.measure import marching_cubes
from scipy.spatial import cKDTree
R,r,c,k=0.36,0.17,0.44,0.06
def F(p):
    x,y,z=p[...,0],p[...,1],p[...,2]
    d1=np.sqrt((np.sqrt(x*x+(z-c)**2+1e-12)-R)**2+y*y+1e-12); d2=np.sqrt((np.sqrt(x*x+(z+c)**2+1e-12)-R)**2+y*y+1e-12)
    m=np.minimum(d1,d2)
    return m-k*np.log(np.exp(-(d1-m)/k)+np.exp(-(d2-m)/k))-r
def grad(p,h=1e-5):
    return np.stack([(F(p+h*e)-F(p-h*e))/(2*h) for e in np.eye(3)],-1)
def proj(p):
    for _ in range(6):
        g=grad(p); p=p-(F(p)/(g*g).sum(-1))[...,None]*g
    return p
h=float(sys.argv[1]); out=sys.argv[2]
def ax(L): n=int(np.ceil(L/h)); return (np.arange(-n,n)+0.5)*h
X,Y,Z=ax(.62),ax(.3),ax(1.1)
P=np.stack(np.meshgrid(X,Y,Z,indexing='ij'),-1)
v,f,_,_=marching_cubes(F(P),0.0); v=v*h+np.array([X[0],Y[0],Z[0]])
v=proj(v)
G=[np.array([a,b,d]) for a in(1,-1) for b in(1,-1) for d in(1,-1)]
def sym(v):
    t=cKDTree(v); s=0; idx=[]
    for g in G: d,i=t.query(v*g); idx.append(i); s=max(s,d.max())
    return idx,s
idx,s=sym(v); print('sym err',s,'V',len(v))
# 대칭 이웃 그래프로 고르게
E=np.vstack([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]); E=np.vstack([E,E[:,::-1]]); E=np.unique(np.vstack([i[E] for i in idx]),axis=0)
for it in range(60):
    s_=np.zeros_like(v); n_=np.zeros(len(v)); np.add.at(s_,E[:,0],v[E[:,1]]); np.add.at(n_,E[:,0],1)
    d=s_/n_[:,None]-v; g=grad(v); g/=np.linalg.norm(g,axis=1)[:,None]; d-=(d*g).sum(1)[:,None]*g
    v=proj(v+0.5*d)
idx,s=sym(v); 
# 대표: x,y,z>0. 순서: 대표가 앞, 그다음 각 반사
rep=np.where((v>0).all(1))[0]; order=np.concatenate([idx[gi][rep] for gi in range(8)])
assert len(np.unique(order))==len(v),(len(np.unique(order)),len(v))
inv=np.empty(len(v),int); inv[order]=np.arange(len(v)); m=len(rep)
base=v[rep]; v=np.vstack([base*g for g in G]); f=inv[f]
# 삼각형 방향과 질
n=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); gc=grad(v[f].mean(1)); flip=(n*gc).sum(1)<0
print('flipped',flip.sum(),'of',len(f)); 
if flip.sum()>len(f)/2: f=f[:,[0,2,1]]
el=np.linalg.norm(v[f]-v[f[:,[1,2,0]]],axis=2); print('edge min/mean/max',el.min(),el.mean(),el.max(),'min on-plane dist',np.abs(v).min(),'euler',len(v)-len(np.unique(np.sort(np.vstack([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]),1),axis=0))+len(f),'reps',m)
print('area',np.linalg.norm(n,axis=1).sum()/2)
with open(out,'w') as o:
    o.write(f'{len(v)} {len(f)} {m}\n'); np.savetxt(o,v,fmt='%.7f'); np.savetxt(o,f,fmt='%d')
