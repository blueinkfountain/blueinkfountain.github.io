import numpy as np, base64, sys, pathlib
b=lambda a: base64.b64encode(a.tobytes()).decode()
H=pathlib.Path(__file__).parent; O=str(H.parents[2]/'assets/flocking')+'/'
def eight(h,name):
    L=open(H/f'eight_{h}.txt').read().split(); n,m,rp=map(int,L[:3]); v=np.array(L[3:3+3*rp],float).reshape(rp,3); f=np.array(L[3+3*n:],int)
    T=np.fromfile(H/f'e{h[2:]}.bin')[:5*rp*n].reshape(rp*n,5)
    raw=np.empty((rp*n,4),np.uint8); raw[:,0]=np.round(T[:,0]*100); raw[:,1]=np.round(np.clip(T[:,1],0,.51)*500); w=lambda a:np.round(((a+np.pi)%(2*np.pi)-np.pi)/np.pi*127)+128
    raw[:,2]=w(T[:,2]); raw[:,3]=w(T[:,3])
    open(O+name,'w').write(f'// 8자 곡면의 측지선 표 (자동 생성: tools/flocking). 대표 꼭짓점마다 모든 꼭짓점까지의 거리, 그다음 측지선과의 차이, 평행이동 각, 출발 방향.\nexport default {{\n  R: 0.36, r: 0.17, c: 0.44, k: 0.06, reps: {rp}, count: {n},\n  points: "{b(np.round(v*20000).astype("<i2"))}",\n  faces: "{b(f.astype("<u2"))}",\n  data: "{b(raw)}",\n}};\n')
    print(name,n,'maxd',T[:,0].max())
def torus(s,name):
    T=np.fromfile(H/f't{s}.bin').reshape(-1,4); q=np.empty((len(T),3),'<i2'); q[:,0]=np.round(T[:,0]*8000); q[:,1]=np.round(np.clip(T[:,1],0,2)*16000); q[:,2]=np.round(((T[:,2]+np.pi)%(2*np.pi)-np.pi)/np.pi*32000)
    open(O+name,'w').write(f'// 토러스의 측지선 표 (자동 생성: tools/flocking). (θ_i, θ_j, Δφ)마다 거리, 그다음 측지선과의 차이, 평행이동 각.\nexport default {{ R: 0.66, r: 0.34, size: {s}, data: "{b(q)}" }};\n'); print(name,len(T))
if len(sys.argv)>1: torus(int(sys.argv[1]),'torus-table.mjs')
if len(sys.argv)>2: eight(sys.argv[2],'eight-table.mjs')
