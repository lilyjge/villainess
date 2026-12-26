"""Swept and folded hair, loose temple curls, a carved plum and pearl drops."""
from geometry import *
from portrait import H,Q,un

def lock(name,sections,guide=Z,n=14,m=3,loops=4.,roll=0.,tint=1.):
    pts=cubic(sections,m)
    path=[V(p[:3]) for p in pts]
    basis=frames(path,guide,follow=.36)
    def pos(a,i):
        x,y,d=basis[i]
        t=i/(len(path)-1)
        b=a+roll*t
        r=1.+.025*sin(5*a+t)+.015*sin(8*a-.7*t)
        p=path[i]+r*(x*(cos(b)*max(pts[i][3],.075))+y*(sin(b)*max(pts[i][4],.075)))
        return H(*p)
    def col(a,i,p):
        t=i/(len(path)-1)
        light=.61+.45*sin(t*pi)**.66+.071*cos(a*4+.5*t)+.32*g(t-.27-.034*sin(a*4),.073)
        return dye('fff9f6',min(1.,light)*.78*tint)
    hair(name).grid(turn(n),range(len(path)),pos,col,'Head',
       uv=lambda a,i,p:(loops*a/tau,i/(len(path)-1)),loop=True,cap=True,wrap_uv=loops)

def mass(name,origin,radii,bright=.63):
    c=V(origin)
    x,y,h=radii
    def point(a,t):return H(*(c+V((x*sin(a)*cos(t),-y*cos(a)*cos(t),h*sin(t)))))
    hair(name).grid(turn(24),span(-1.53,1.53,13),point,dye('fff8ef',bright),'Head',
             uv=lambda a,t,p:(a*7/tau,t/pi),loop=True,wrap_uv=7,cap=True)

def temple_wing(s):
    # Two boundary rails meet in a clean center part. As the lock turns the
    # ear its section changes from vertical to oblique and the ridge twists.
    rails=[
        (-.2,-157,213,-.2,-162,245,.68),
        (7,-156,187,3,-166,244,12.),
        (25,-152,163,14,-165,241,23.),
        (48,-143,154,32,-161,242,29.),
        (72,-131,167,49,-155,252,33.),
        (94,-112,188,64,-148,281,34.),
        (115,-92,213,79,-132,311,35.),
        (134,-68,233,98,-107,342,35.),
        (153,-42,242,125,-73,364,32.),
        (160,-14,242,142,-38,370,32.),
        (157,20,231,150,14,363,32.),
        (148,68,209,151,69,333,31.),
        (126,108,190,135,122,288,32.),
        (99,139,166,115,164,238,33.),
        (78,160,155,91,189,188,28.),
        (59,166,154,59,183,170,14.)]
    sections=cubic(rails,3)
    axes=[]
    for i,r in enumerate(sections):
        edge1=V(r[:3]);edge2=V(r[3:6])
        center=(edge1+edge2)*.5
        radius=(edge1-edge2)*.5
        u=i*2/3
        radial=unit((smooth(3,17,u),-1+1.61*smooth(10,27,u),-.076*sin(pi*u/31)))
        radial=unit(radial-radius*(radius.dot(radial)/radius.length_squared))
        axes.append((center,radius,radial*r[-1]))
    def point(a,i):
        c,w,d=axes[i]
        t=i/(len(axes)-1)
        k=1.+.022*sin(5*a-3*t)+.016*sin(9*a+5*t)
        p=c+k*(w*cos(a)+d*sin(a))
        # Flatten the low outer roll into a continuous sweep at the ear.
        fall=smooth(40.,140.,p.x)*smooth(100.,20.,p.y)
        p.x-=6.*fall
        p.z-=12.*fall
        if i<10:p.x=max(-.26,p.x)
        return H(*right(p,s))
    def tint(a,i,p):
        t=i/(len(axes)-1)
        value=.63+.23*sin(pi*t)+.32*g(t-.18+.029*cos(a*2),.074)+.11*cos(5*a-2.4*t)
        return dye('fffafb',min(1.,value)*.73)
    hair('Temple wing'+side(s)).grid(turn(36),range(len(axes)),point,tint,'Head',
        uv=lambda a,i,p:(4*a/tau,i/(len(axes)-1)),loop=True,wrap_uv=4.,flip=s>0,cap=True)
    # Fine strands leave the part, pass in front of the brow and taper
    # behind the temple. Separate ends prevent a square fringe at the skin.
    for k in range(5):
        arc=[]
        shift=sin(3.73*k+.88*s)
        track=[(12+1.4*k,-168,222),(31+1.7*k,-173,243+1.2*shift),
               (53.+1.05*k,-174,264.+5.2*shift),
               (74.+.96*k,-163,292.+4.82*shift),(95,-144,317.+2*shift),
               (114,-117,340.),(124,-62,369.)]
        points=cubic(track,4)
        for i,(x,y,v) in enumerate(points):
            t=i/(len(points)-1)
            drift=sin(pi*t)*sin(2.3*t+.73*k+.39*s)
            pos=H(s*(x+2.47*drift),y-.62*k,v+1.96*drift)
            arc.append((*pos,Q*(.03+(.46-.047*k)*sin(pi*t)**.73)))
        hair('Fine wisps'+side(s)).thread(arc,'eee0d8','Head',n=4,guide=Z)
    # A few strands slip above the crest before tucking back into the
    # same roll. Track the actual section, including its twist over the ear.
    for k,a in enumerate((1.08,1.54,1.79,2.15,2.42,2.71)):
        arc=[]
        for i in range(3,33):
            t=(i-3)/29
            phase=a+.17*cos(4.6*t+2.97*k+.69*s)
            center=H(*right(axes[i][0],s))
            p=point(phase,i)
            lift=-1.72+(3.6+1.82*sin(3.83*k+2.82*t))*sin(pi*t)**1.37
            p+=(p-center).normalized()*(lift*Q)
            arc.append((*p,Q*(.063+.36*sin(t*pi)**.74)))
        hair('Crest hairs'+side(s)).thread(arc,'ffeae0','Head',n=3,guide=Z)

def hairdo():
    mass('Foundation',(0.,27.,261.),(153.,174.,140.),.49)
    mass('Knot at nape',(0.,114.,368.),(112.,124.,126.),.61)
    mass('Tied bun',(0.,164.,158.),(86.,72.,101.),.47)
    for s in (1,-1):
        suffix=side(s)
        def sweep(name,points,guide=Z,**kwargs):
            lock(name+suffix,[(x*s,y,v,w,h) for x,y,v,w,h in points],guide,**kwargs)
        sweep('Crown',[(.1,-145,217,2,5),(4,-136,181,21,18),
                 (20,-117,155,42,28),(42,-64,146,57,33),(52,-11,146,68,38),
                 (66,43,155,64,35),(70,90,165,57,32),(62,144,174,47,33),
                 (33,172,163,32,22),(11,174,155,14,12)],X,n=18,roll=.21*s)
        sweep('Raised sweep',[(.4,-143,217,6,5),(24,-143,184,32,23),(60,-118,181,39,35),
                 (88,-67,187,50,40),(105,-14,200,50,38),(113,35,203,49,32),
                 (110,81,201,44,32),(97,118,179,35,31),(72,154,167,26,21),(50,172,158,12,12)],Z,n=16)
        sweep('Fold over ear',[(36,-130,201,12,9),(67,-119,209,31,27),(95,-99,232,35,29),(110,-62,246,39,34),
                 (123,6,258,46,36),(121,71,245,51,33),(113,118,226,57,37),
                 (91,151,198,47,33),(62,174,176,28,23)],Z,n=14,m=3)
        temple_wing(s)
        sweep('Nape roll',[(99,16,320,14,14),(102,53,341,25,25),(83,89,382,35,33),
                 (53,127,415,39,44),(35,158,444,41,46),(34,187,433,45,44),
                 (31,203,398,45,39),(27,210,364,49,33),(21,206,322,32,29),
                 (13,192,265,19,18)],X,n=18,roll=.23*s,loops=4.)
        sweep('Back twist',[(83,46,307,23,12),(114,82,319,31,31),(106,126,336,41,41),
                 (93,166,348,40,33),(67,190,348,31,34),(37,177,340,18,17)],Z,n=12)
        sweep('Loose curl',[(109,-74,298,6,4),(117,-63,333,6,4),(125,-53,364,4.2,2.7),
                 (132,-49,404,2.85,2.12),(140,-46,447,2.21,1.92),(140,-45,479,1.81,1.66),
                 (132,-43,509,1.56,1.3),(120,-41,540,1.19,1.14),(115,-38,565,.63,.61),
                 (122,-36,586,.06,.04)],X,n=6,m=3,loops=1.)
        sweep('Fine curl',[(119,-59,335,1.1,1.04),(122,-55,362,1.31,1.12),(124,-51,389,1.16,1.02),
                 (132,-49,425,.87,.81),(138,-49,455,.64,.6),(136,-51,485,.41,.35),
                 (124,-57,521,.05,.04)],X,n=4,m=3,loops=1.)
    lock('Low folded loop',[(0,121,199,12,18),(0,165,213,67,36),(0,215,226,102,49),
          (0,233,268,121,60),(0,246,318,110,51),(0,235,379,85,39),
          (0,211,427,64,33),(0,180,461,43,26),(0,132,449,19,11)],X,n=24,m=3,loops=6.)
    lock('Top loop',[(-61,161,142,24,25),(-75,152,110,45,43),(-66,146,84,51,49),
          (-37,143,65,58,47),(0,144,61,63,45),(30,149,66,64,48),
          (57,159,88,60,50),(67,176,121,50,44),(51,189,150,43,37),
          (21,185,160,25,24)],Y,n=22,m=3,roll=.12,loops=5.)
    lock('Second loop',[(-53,165,170,15,13),(-78,178,143,42,39),(-89,207,114,47,40),
          (-75,237,104,51,46),(-47,253,120,56,51),(-21,256,151,54,52),
          (23,244,163,50,50),(56,225,158,46,44),(82,207,132,46,45),
          (77,188,117,37,34),(55,159,123,29,28)],Z,n=18,m=3,loops=5.)
    lock('Wrapped band',[(-102,164,160,18,15),(-84,107,133,23,24),(-45,77,111,25,23),
          (10,66,107,27,24),(59,86,115,28,24),(88,128,138,24,23),
          (102,163,163,21,19),(91,205,181,22,19),(64,228,201,18,19),
          (34,234,210,15,14),(-15,226,213,13,11),(-63,192,198,14,13)],Z,n=12,m=2)

def plum():
    path=[(-231,191,184,1.1),(-230,190,183.4,4.8),(-227,188,182,7.54),(-223,185,179.7,8.67),(-215,179,175.3,9.13),
          (-149,136,139.8,9.2),(-121,118,124.8,8.7),(-96,102,119.,8.1),(-71,86,121.,7.4),
          (-14,50,137,4.8),(26,25,152,2.9),(37,18,161,.55)]
    stone('Nephrite hairpin').thread([(*H(x,y,v),w*Q) for x,y,v,w in cubic(path,1)],'b4c9ac','Head',n=12,guide=Z)
    hub=V((-136.,121.,119.))
    normal=unit((-.712,-.7,-.068))
    outward=unit(Z.cross(normal))
    vertical=unit(outward.cross(normal))
    if vertical.z>0:vertical=-vertical
    def mount(x,y,z):
        return H(*(hub+outward*x*1.26+vertical*y+normal*z))
    metal('Plum heart').oval(mount(0,0,1.),3.15,'d5a45e','Head',10,6)
    for i,a in enumerate(turn(5,.025)):
        def petal(k,t):
            w=16.7*max(.0001,sin(pi*(t*.953+.017)))**.49*(.67+.46*t)*cos(k)
            l=2.7+t*(40.2+1.07*sin(a))
            rise=2.2+6.7*t**1.6+4.42*cos(k)**2*sin(pi*t)+3.77*sin(k)+.56*cos(k*8.)*sin(pi*t)
            return mount(l*sin(a)+w*cos(a),l*cos(a)-w*sin(a),rise)
        def color(k,t,p):
            return blend('e6bc9c','fffbf4',.23+.87*t+.1*cos(3*k)+.22*cos(8*k)*sin(pi*t))
        stone('Carved plum').grid(turn(24),tier(10),petal,color,'Head',loop=True,cap=True,
                    flip=outward.cross(normal).dot(vertical)<0)
    for view in [-1,1]:
        for i,a in enumerate(turn(8,.25)):
            length=11.1+2.7*sin(3*a)
            p0=mount(0,0,3.5*view)
            p1=mount(length*sin(a),length*cos(a),14.1*view)
            metal('Anthers').thread([(*p0,.28),(*p1,.21)],'e4a746','Head',n=4)
            metal('Anthers').oval(p1,.697,'ffcc76','Head',6,4)
        stone('Plum center').oval(mount(0,0,12.*view),1.37,'f9c169','Head',9,5)

def pearls():
    for s in [1,-1]:
        suffix=side(s)
        origin=V((34.75*s,-5.71,134.1))
        b='Earring'+suffix
        metal('Hook'+suffix).thread([(*(origin+V((.61*s*cos(a),1.74*cos(a),1.69*sin(a)))),.233) for a in turn(14)],'dfa14e','Head',n=5,loop=True)
        for h,r in [(1.88,.58),(2.84,.74),(3.77,.57)]:
            metal('Hook'+suffix).oval(origin+Z*h,r,'e3ab5d',b,7,4)
        def bead(a,t):
            w=2.32*cos(t)*(1.+.19*sin(t))
            return origin+V((w*sin(a),-w*cos(a),7.09+3.05*sin(t)))
        stone('Pearl drop'+suffix).grid(turn(16),span(-1.52,1.52,12),bead,
         lambda a,t,p:blend('fff5e8','dca980',.29-.24*sin(t)),b,loop=True,cap=True)

def build():
    hairdo()
    plum()
    pearls()
