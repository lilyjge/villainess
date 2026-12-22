"""The supporting volumes, slippers and hands. Hidden legs carry their own weights."""
from geometry import *
from rig import handpoint, digit, wrist, finger_data, PALM, ACROSS, BACK

def neck():
    section=Curve([(138.,15.,18.,-4.1),(152.,16.7,19.1,-3.4),(163.,16.5,18.7,-2.5),
                   (174.,16.9,18.55,-1.25),(185.,20.8,21.8,-1.6),(200.,32.,26.,-.8),
                   (221.,47.,31.,0.)])
    def point(a,v):
        x,h,y=section(v)
        return arc(a,x,h,y,v)
    def color(a,v,p):
        return blend('ffd8c2','ca7e69',.5*g(v-158,11)+.20*g(v-193.,10)+.12*abs(sin(a)))
    def bone(a,v,p):
        if v<166.:return weights('Head','Neck',smooth(139.,166.,v))
        return weights('Neck','Chest',smooth(169.,204.,v))
    skin('Neck and throat').grid(turn(26),section.sample(2),point,color,bone,loop=True,cap=True)

def feet():
    # Compressed toe to slim heel, independently curved around the arch.
    levels=[
        (0.,11.7,17.,8.,813.,821.),
        (1.,13.,22.,4.,826.,831.),
        (2.,14.,29.,-1.,832.,837.),
        (3.,15.2,43.,-10.,834.,842.),
        (4.,16.5,51.,-17.,836.,845.),
        (5.,17.3,54.,-19.,840.,847.),
        (6.,17.8,55.5,-19.5,845.9,850.5),
        (7.,17.4,55.,-19.5,851.5,852.5),
        (8.,16.5,54.2,-19.5,854.3,853.6),
        (9.,16.3,54.,-19.5,857.5,854.1),
        (10.,15.7,53.5,-19.5,859.,854.5)]
    last=Curve(levels)
    for s in [1,-1]:
        suffix=side(s)
        foot='Foot'+suffix;toe='Toe'+suffix
        def tip(a,t,p):return weights(foot,toe,smooth(-32,-61,p.y))
        def point(a,t):
            w,d,y,v,b=last(t)
            f=cos(a)
            mid=clamp(t/4.)
            x=w*spow(sin(a),mix(1.,.79,mid))*(1.+.10*f*mid)
            y=y-d*spow(f,mix(1.,.8,mid))
            y-=11.66*smooth(-12.,-74.,y)
            return V((s*(22.5+x-.042*y),y,mix(b,v,smooth(-.69,.7,f))))
        def color(a,t,p):
            if t<=1.9:return 'efb8a2'
            if t<3:return 'ba9381'
            if t<4:return 'f7dfcb'
            if t<7.6:return blend('fff0db','ecd6c4',.45*g(t-7.,1.45))
            if t<8.5:return 'd2ac80'
            return 'bd885e'
        trim('Slipper'+suffix).grid(turn(24),[0,1,1.85,2.,2.8,3.,4.,5.,6.,7.,7.55,7.75,8.,9.,10.],point,color,tip,loop=True,flip=s<0,cap=True)
        for t,r,c in [(3.6,.67,'fff2de'),(7.58,.43,'edd2a8')]:
            trim('Slipper piping'+suffix).thread([(*point(a,t),r) for a in turn(22)],c,tip,n=4,guide=Z,loop=True,follow=.6)
        trim('Heel'+suffix).grid(turn(12),[852.,855.,858.6,859.],lambda a,v:V((s*(22.+13.2*spow(sin(a),.59)),16.7-14.1*spow(cos(a),.61),v)),'b58358',foot,loop=True,flip=s<0,cap=True)
        # A small spray follows the vamp.
        def on_vamp(a,t):
            p=point(a,t)
            p.z-=.49
            return p
        trim('Vamp embroidery'+suffix).thread([(*on_vamp(a,5.47-.2*sin(a*3.5)),.42) for a in span(-.91,.64,8)],'839bbc',tip,n=4)
        for a,t,r in [(-.09,5.33,1.),(.51,5.2,.69),(-.71,5.45,.56)]:
            anchor=on_vamp(a,t)
            for b in turn(5):
                x=anchor+V((s*cos(b)*2.6*r,sin(b)*1.85*r,-.19-sin(b)*.71*r))
                trim('Vamp embroidery'+suffix).oval(x,(r*1.17,r*.92,r*1.91),'9aaecd',tip,6,3,axes=(unit(V((-sin(b),cos(b),0.))),Z,unit(V((cos(b),sin(b),-.22*sin(b))))))
            metal('Shoe button'+suffix).oval(anchor,.99*r,'deb474',tip,6,3)
        # Enough hidden volume to support low camera angles through the hem.
        leg=Curve([(394,19,16,22,2),(432,21.5,17.,25,1),(512,24,21,25,-1),
                   (598,27,20,23,-8),(618,27.5,19.4,22,-10),(650,27.,21.2,22.,-4),
                   (694,26.,21.6,23.,5),(747,25.,16.6,18.9,9),(799,23.,10.5,13.2,10),
                   (820,23.,10.9,13.4,9),(837,23.,11.4,15.,7)])
        def legpoint(a,v):
            x,w,h,y=leg(v)
            return V((s*(x+w*sin(a)),y-h*cos(a),v))
        def legweights(a,v,p):
            if v<500:w=weights('Hips','Thigh'+suffix,smooth(364,429,v))
            elif v<734:w=weights('Thigh'+suffix,'Shin'+suffix,smooth(575,659,v))
            else:w=weights('Shin'+suffix,foot,smooth(800,835,v))
            # Follow the line of the hem under cloth, articulate fully at the ankle.
            under=weights('Skirt','Hem'+suffix,smooth(573.,778.,v))
            return wmix(under,w,.32+.68*smooth(664.,813.,v))
        skin('Under-robe leg'+suffix).grid(turn(12),leg.sample(1),legpoint,'efd0b8',legweights,loop=True,cap=True,flip=s<0)

def palms():
    """A 36-vertex wrist loop branches into four 12-vertex finger loops.
    Three common web vertices are shared at every fork. Thumb and nail beds
    remain separate, so pinch and joint adjustments can move independently.
    """
    palm=Curve([(-42,13.4,14.3,1.),(-18.,11.2,11.,0.),(-9.,9.4,9.2,0.),(.0,8.95,7.74,-.19),
                (5.,10.35,7.67,-.21),(10.,11.94,7.23,-.48),(16.,12.66,6.4,-.37),
                (20.,12.85,5.27,-.11),(24.5,12.37,4.39,.09)])
    knuckles=Curve([(-1.,24.),(-.75,26.5),(-.5,26.7),(-.25,28.3),(0.,27.5),(.25,27.1),
                    (.5,25.),(.75,24.6),(1.,22.8)])
    for s in [1,-1]:
        suffix=side(s)
        hand='Hand'+suffix
        key='Pinch'+suffix
        surface=hands('Palm'+suffix)
        def attach(a,b):
            assert len(a)==len(b)
            n=len(a)
            for i in range(n):
                j=(i+1)%n
                surface.face([a[i],a[j],b[j],b[i]],[(i/n,0.),((i+1)/n,0.),((i+1)/n,1.),(i/n,1.)],s<0)
        def tone(t,slope=0.):
            return blend('ffdac3','e9967b',.164+.119*g(t-29.,4.2)+.043*slope)
        # Common dorsal and palmar edges. The two end points are the sides
        # of the index and pinky, the inner points are interdigit webs.
        row={}
        for j,t in enumerate(palm.t):
            w,h,d=palm(t)
            wt=weights('Forearm'+suffix,hand,smooth(-10.,11.,t))
            fade=smooth(5.,24.5,t)
            row={}
            for n in range(17):
                a=n/8.-1.
                z=t+fade*(knuckles(a)[0]-24.5)
                b=sin(a*1.365)
                outer=mix(b,a*.975,fade)
                thick=mix(cos(a*1.365),(.49+.51*sqrt(max(0.,1.-a*a))),fade)
                for polarity in [1,-1]:
                    q=d+polarity*h*thick-.56*fade*a*a-.55*g(b+.54,.28)*g(t-13.,7.)
                    pos=handpoint(s,z,outer*w,q)
                    row[n,polarity]=surface.vert(pos,tone(z,polarity),wt,None)
                if n in (0,16) or (n%4==0 and t==palm.t[-1]):
                    pos=handpoint(s,z+fade*(.77 if n in (0,16) else .91),w*a,d-.52*a*a)
                    row[n,0]=surface.vert(pos,tone(z,0.),wt,None)
            ring=([row[n,1] for n in range(17)]+[row[16,0]]+
                  [row[n,-1] for n in range(16,-1,-1)]+[row[0,0]])
            if j:attach(previous,ring)
            else:surface.face(ring,[(.5,.5)]*len(ring),s>0)
            previous=ring
        for i in range(-1,4):
            name='Thumb' if i<0 else finger_data[i][0]
            rad=3.94 if i<0 else finger_data[i][4]
            steps=[0.,.109,.218,.379,.492,.567,.68,.752,.833,.915,.97,.999]
            def finger_path(closed):
                p=[digit(s,i,t,closed) for t in steps]
                return p,frames(p,right(BACK,s),follow=.56)
            path0=finger_path(False);path1=finger_path(True)
            def point(k,j,closed=False):
                positions,fr=path1 if closed else path0
                t=steps[j]; a,b,d=fr[j]
                u=(k-2)*pi/6.
                w=rad*(1.013-.223*t+.071*g(t-.486,.072)+.041*g(t-.77,.062))
                if i<0:w*=(1.+.405*g(t-.207,.235))*(.51+.49*smooth(0.,.28,t))
                if t>.92:w*=sqrt(max(.033,1.-((t-.92)/.082)**2))
                width=w*(.92+.041*smooth(.07,.28,t))
                return positions[j]+w*cos(u)*a+width*sin(u)*b*s
            def fw(t):
                if t<=.34:return weights(hand,name+suffix,smooth(.04,.291,t))
                return weights(name+suffix,name+'Tip'+suffix,smooth(.384,.644,t))
            surface=hands(name+suffix)
            if i>=0:
                prev=([row[4*i+k,1] for k in range(5)]+[row[4*i+4,0]]+
                      [row[4*i+k,-1] for k in range(4,-1,-1)]+[row[4*i,0]])
            for j in range(1 if i>=0 else 0,len(steps)):
                t=steps[j]
                color=blend('ffdac3','e9967b',.156+.136*g(t-.1,.171)+.236*g(t-.51,.087)+.33*g(t-.928,.134))
                ring=[]
                for k in range(12):
                    ring.append(surface.vert(point(k,j),color,fw(t),{key:point(k,j,True)}))
                if j>0:attach(prev,ring)
                else:surface.face(ring,[(.5,.5)]*len(ring),s>0)
                prev=ring
            surface.face(prev,[(.5,.5)]*len(prev),s<0)
            def nail(u,j,closed=False):
                positions,fr=path1 if closed else path0
                x,y,t=fr[j]
                if i<0:x,y=unit(x-y*.41*s),unit(y+x*.41*s)
                w=rad*[.41,.65,.62,.36][j-7]
                a=rad*[.939,.914,.87,.675][j-7]
                return positions[j]+x*(a-.197*rad*(u*u))+y*w*u+t*((-.19 if j==7 else .37)*(1.-u*u))
            hands('Nails'+suffix).grid(span(-1,1,4),[7,8,9,10],nail,lambda u,j,p:'ffe6d5' if j==10 else 'f6b19e',name+'Tip'+suffix,keys=lambda u,j,p:{key:nail(u,j,True)})

def build():
    neck()
    feet()
    palms()
