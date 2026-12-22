"""Shared surface and deformation tools for the consort.

Coordinates follow the costume plate. X is the character's left, Y recedes
into the page and V increases down the drawing. Convert once at mesh creation.
"""
import bpy, math, bisect, json
from math import pi, tau, cos, sin, sqrt, exp, atan2, asin, acos, hypot
from mathutils import Vector as V, Matrix, Quaternion
import numpy as np
from pathlib import Path
from functools import lru_cache
from collections import defaultdict

BASE = Path(__file__).resolve().parent.parent
S = .00215
FLOOR = 859
X,Y,Z = V((1,0,0)),V((0,1,0)),V((0,0,1))
def world(p): return V((p[0]*S, p[1]*S, (FLOOR-p[2])*S))
def drawing(x,y,z): return V((x/S,-z/S,FLOOR-y/S))
def right(p,s): return V((p[0]*s,p[1],p[2]))
def side(s): return '_L' if s>0 else '_R'
def unit(p): return V(p).normalized()
def mix(a,b,t): return a+(b-a)*t
def clamp(t,a=0.,b=1.): return max(a,min(t,b))
def smooth(a,b,t):
    x=clamp((t-a)/(b-a))
    return x*x*(3.-2.*x)
def g(x,r): return exp(-(x/r)**2)
def spow(x,k): return math.copysign(abs(x)**k,x)
def span(a,b,n): return [mix(a,b,i/n) for i in range(n+1)]
def tier(n): return [i/n for i in range(n+1)]
def turn(n,origin=0): return [origin+tau*i/n for i in range(n)]
def plane(x,y,dy=0,v=0): return V((x,y+dy,v))
def arc(a,w,h,y,v): return V((w*sin(a),y-h*cos(a),v))
def resolve(f,*args): return f(*args) if callable(f) else f
def polate(c,d,t): return tuple(mix(a,b,t) for a,b in zip(c,d))
@lru_cache(None)
def linear(c):
    if isinstance(c,str):
        a=[int(c[i:i+2],16)/255 for i in (0,2,4)]
        return tuple(((x+.055)/1.055)**2.4 if x>.04045 else x/12.92 for x in a)
    return c
def dye(c,a): return tuple(x*a for x in linear(c))
def blend(c,d,t): return polate(linear(c),linear(d),clamp(t))
def weights(a,b,t):
    if t<=.00001: return a
    if t>=.99999: return b
    return {a:1.-t,b:t}
def wmix(a,b,t):
    if t<.00001:return a
    if t>.99999:return b
    d=defaultdict(float)
    for k,c in [(a,1-t),(b,t)]:
        if type(k)==str: d[k]+=c
        else:
            for name,f in k.items():d[name]+=f*c
    return dict(d)
def cubic(values,n=2,loop=False):
    """Uniform C1 interpolating cubic through a list of vectors and scalars."""
    q=np.array(values,dtype=np.float64)
    if n<=1 or len(q)<2:return q.tolist()
    p=np.concatenate((q[-1:] if loop else 2*q[:1]-q[1:2],q,q[:2] if loop else 2*q[-1:]-q[-2:-1]))
    out=[]
    for a,b,c,d in zip(p,p[1:],p[2:],p[3:]):
        h=(c-a)*.5
        j=(d-b)*.5
        for i in range(n):
            u=i/n
            out.append((b+u*(h+u*(3*(c-b)-2*h-j+u*(h+j+2*(b-c))))).tolist())
    if not loop:out.append(q[-1].tolist())
    return out

class Curve:
    """Interpolating sections with monotone slopes and uneven spacing."""
    def __init__(self,points):
        m=np.array(points,float)
        self.t=list(m[:,0])
        self.data=[]
        q=m[:,1:]
        h=np.diff(m[:,0])[:,None]
        assert (h>0).all()
        slope=np.diff(q,axis=0)/h
        tangents=np.vstack((slope[0],(slope[:-1]+slope[1:])*.5,slope[-1]))
        for i in range(1,len(q)-1):
            a,b=slope[i-1],slope[i]
            tangents[i]=np.where(a*b<=0.,0.,np.sign(a)*np.minimum(abs(tangents[i]),2.*np.minimum(abs(a),abs(b))))
        for i in range(len(h)):
            a=q[i]
            b=tangents[i]
            c=(3*slope[i]-b*2-tangents[i+1])/h[i]
            d=(b+tangents[i+1]-2*slope[i])/(h[i]*h[i])
            self.data.append(list(zip(a.tolist(),b.tolist(),c.tolist(),d.tolist())))
    def __call__(self,t):
        i=max(0,min(len(self.data)-1,bisect.bisect_right(self.t,t)-1))
        u=clamp(t,self.t[0],self.t[-1])-self.t[i]
        return tuple(a+u*(b+u*(c+u*d)) for a,b,c,d in self.data[i])
    def sample(self,n):
        return [t for a,b in zip(self.t,self.t[1:]) for t in span(a,b,n)[:-1]]+[self.t[-1]]

def frames(path,guide=X,loop=False,follow=0.):
    """Transport a section smoothly along a lock, finger, wire or hem."""
    out=[]
    def project(t,axis):
        v=axis-t*axis.dot(t)
        return unit(v) if v.length>.00001 else unit(t.orthogonal())
    for i,p in enumerate(path):
        a=unit(p-path[i-1]) if i or loop else unit(path[1]-p)
        b=unit(path[(i+1)%len(path)]-p) if i+1<len(path) or loop else a
        tangent=unit(a+b)
        ideal=project(tangent,V(resolve(guide,i,p)))
        if i==0:normal=ideal
        else:
            normal=out[-1][2].rotation_difference(tangent) @ normal
            if follow:
                if normal.dot(ideal)<0:ideal=-ideal
                normal=unit(mix(normal,ideal,follow))
        out.append((normal,tangent.cross(normal),tangent))
    if loop:
        x,y,t=out[0]
        final=out[-1][2].rotation_difference(t) @ out[-1][0]
        angle=atan2(final.dot(y),final.dot(x))
        for i,(x,y,t) in enumerate(out):
            a=-angle*i/len(out)
            out[i]=(x*cos(a)+y*sin(a),y*cos(a)-x*sin(a),t)
    return out

class Part:
    """One skin primitive with independently named editable islands."""
    def __init__(self,name,material):
        self.name,self.material=name,material
        self.verts,self.faces,self.uv,self.tint,self.skin=[],[],[],[],[]
        self.keys=defaultdict(dict)
        self.regions={}
        self.region=''
    def mark(self,name):
        self.region=name
        self.regions.setdefault(name,[])
        return self
    def vert(self,p,c,b,keys):
        i=len(self.verts)
        self.verts.append(V(p))
        self.tint.append((*linear(c),1.))
        self.skin.append(b)
        if self.region:self.regions[self.region].append(i)
        if keys:
            for k,q in keys.items(): self.keys[k][i]=V(q)
        return i
    def face(self,idx,uv,flip):
        # Mesh coordinates change handedness when V becomes Blender Z.
        self.faces.append(tuple(idx if flip else reversed(idx)))
        self.uv.extend(uv if flip else reversed(uv))
    def grid(self,U,T,point,color,bone,uv=None,keys=None,loop=False,across=False,
             flip=False,cap=False,wrap_uv=None):
        """Grid with optional wrapped U and V. Colors and skin are per vertex.
        Shape keys use absolute coordinates. UV seams are stored per corner.
        """
        rows=[]
        wt=len(U);ht=len(T)
        for j,t in enumerate(T):
            row=[]
            for i,u in enumerate(U):
                p=V(point(u,t))
                c=resolve(color,u,t,p)
                b=resolve(bone,u,t,p)
                m=resolve(keys,u,t,p)
                k=self.vert(p,c,b,m)
                st=uv(u,t,p) if uv else (i/(wt-1+loop),j/(ht-1+across))
                row.append((k,st))
            rows.append(row)
        for j in range(ht-1+across):
            r0=rows[j];r1=rows[(j+1)%ht]
            for i in range(wt-1+loop):
                i1=(i+1)%wt
                q=(r0[i],r0[i1],r1[i1],r1[i])
                uv4=[v[1] for v in q]
                if i1==0 and (wrap_uv or uv is None):
                    for a in (1,2): uv4[a]=(uv4[a][0]+(wrap_uv or 1.),uv4[a][1])
                self.face([v[0] for v in q],uv4,flip)
        if cap and loop and not across:
            for row,reverse in ((rows[0],not flip),(rows[-1],flip)):
                self.face([v[0] for v in row],[v[1] for v in row],reverse)
        return rows
    def oval(self,center,radii,color,bone,n=10,m=6,axes=None,keys=None):
        ctr=V(center)
        a,b,c=axes or (X,Y,Z)
        if isinstance(radii,(float,int)):radii=(radii,)*3
        a,b,c=a*radii[0],b*radii[1],c*radii[2]
        def point(u,v):return ctr+cos(v)*(a*cos(u)+b*sin(u))+c*sin(v)
        return self.grid(turn(n),span(-1.502,1.502,m),point,color,bone,keys=keys,loop=True,cap=True,flip=a.cross(b).dot(c)<0)
    def thread(self,pts,color,bone,n=6,steps=1,loop=False,guide=X,follow=0.,ratio=1.,keys=None,uv=None,cap=True):
        p=cubic(pts,steps,loop)
        path=[V(k[:3]) for k in p]
        basis=frames(path,guide,loop,follow)
        def point(a,j):
            x,y,t=basis[j]
            w=max(.0005,p[j][3])
            h=max(.0005,p[j][4]) if len(p[j])>4 else w*ratio
            return path[j]+w*cos(a)*x+h*sin(a)*y
        return self.grid(turn(n),range(len(p)),point,color,bone,uv=uv,keys=keys,loop=True,across=loop,cap=cap and not loop)
    def write(self,rig,mat,collection):
        if not self.verts:return None
        mesh=bpy.data.meshes.new(self.name)
        ob=bpy.data.objects.new(self.name,mesh)
        collection.objects.link(ob)
        ob.parent=rig
        mesh.from_pydata([tuple(world(p)) for p in self.verts],[],self.faces,shade_flat=False)
        mesh.materials.append(mat)
        uv=mesh.uv_layers.new(name='Weave')
        uv.uv.foreach_set('vector',np.array(self.uv,dtype=np.float32).ravel())
        pigment=mesh.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
        pigment.data.foreach_set('color',np.asarray(self.tint,dtype=np.float32).ravel())
        mesh.color_attributes.active_color=pigment
        mesh.update()
        assigned=defaultdict(lambda:defaultdict(list))
        for i,binding in enumerate(self.skin):
            w={binding:1} if isinstance(binding,str) else binding
            pairs=sorted(((k,v) for k,v in w.items() if v>.0001),key=lambda x:-x[1])[:4]
            total=sum(v for k,v in pairs)
            assert total>0.
            for k,v in pairs:
                assert k in rig.data.bones, k
                assigned[k][round(v/total,6)].append(i)
        for k,groups in assigned.items():
            grp=ob.vertex_groups.new(name=k)
            for w,ids in groups.items():grp.add(ids,w,'REPLACE')
        if self.keys:
            ob.shape_key_add(name='Basis',from_mix=False)
            for name,changes in self.keys.items():
                block=ob.shape_key_add(name=name,from_mix=False)
                block.value=0.0
                values=[world(changes.get(i,p)) for i,p in enumerate(self.verts)]
                block.data.foreach_set('co',np.array(values,dtype=np.float32).ravel())
        mod=ob.modifiers.new('Court gestures','ARMATURE')
        mod.object=rig
        for name,idx in self.regions.items():
            if idx:ob.vertex_groups.new(name='Study • '+name).add(idx,1.,'REPLACE')
        print('Surface',self.name,len(mesh.vertices),len(mesh.loop_triangles),list(self.keys))
        return ob

PARTS={}
def part(name,mat,region):
    if name not in PARTS:PARTS[name]=Part(name,mat)
    return PARTS[name].mark(region)
def skin(region):return part('Porcelain','Skin',region)
def fabric(region):return part('MoonSilk','Fabric',region)
def trim(region):return part('SilkFloss','Thread',region)
def stone(region):return part('Nephrite','Jade',region)
def metal(region):return part('Filigree','Gold',region)
def face(region):return part('Expression','Face',region)
def iris(region):return part('Amber','Iris',region)
def hair(region):return part('Ink','Hair',region)
def hands(region):return part('Hands','Skin',region)
