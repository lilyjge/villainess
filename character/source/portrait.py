"""Portrait study coordinates, skin, expressive lids, gaze and lips."""
from geometry import *

Q=.286
def H(x,y,v):return V((Q*x,Q*y-5.1,164.+(v-528.)*Q))
def un(p):return V((p.x/Q,(p.y+5.1)/Q,528.+(p.z-164.)/Q))

# Brow, orbit, cheek, jaw and chin have separate changes in curvature.
# v from top of the portrait, half-width, front, rear, turn, exponent.
section=Curve([(141,8,8,18,0.,.98),(147,42,54,61,0.,.98),(161,74,88,101,1.,.98),
  (188,103,125,132,1.,.94),(220,124,149,146,1.,.91),(263,133,163,163,-1.,.86),
  (299,132,168,168,-3.,.80),(319,129.5,168,170,-8.,.75),(338,126.5,165,168,-12.,.72),
  (351,124.,160,166,-15.,.705),(366,122.,156,161,-16.,.66),(383,119.,157,154,-21.,.65),
  (401,113.8,158.8,144,-29.,.669),(418,107.2,158.6,129,-33.,.679),
  (434,101.2,157.4,104,-39.,.704),(450,93.3,157.7,80.,-45.,.709),
  (463,85.5,157.5,57.,-54.,.73),(475,76.2,155.6,26.,-64.,.74),
  (488,63.8,150.6,-7.,-74.,.755),(499,51.5,147.1,-39.,-89.,.783),
  (511,38.3,147.4,-67.,-99.,.815),(520,25.6,145.5,-92.,-114.,.845),
  (525,16.4,142.7,-110.,-124.,.907),(527.7,6.27,138.4,-122.,-130.,.959),
  (528.,1.8,136.1,-127.,-131.,.99)])
def planes(x,v):
    a=abs(x)
    y=8.6*g(a-61.,41.)*g(v-361.+.147*(a-61),18.5)
    y-=3.26*g(a-69.,43.)*g(v-326.+.124*(a-61),18.2)
    y-=4.1*g(a-67.,37.)*g(v-395.+.073*(a-66),23.)
    y-=.94*g(a-56.,23.)*g(v-379.+.088*(a-56),5.5)
    # Soft high bridge, a low projecting tip and the sculpted wings.
    y-=6.7*g(a,19.5)*g(v-371.,38.)
    y-=11.2*g(a,13.9)*g(v-404.,29.)
    y-=19.6*g(a,15.7)*g(v-422.,17.34)
    y-=9.3*g(a-13.2,8.53)*g(v-430.,11.41)
    y+=4.1*g(a-10.,4.)*g(v-437.,3.9)
    y-=3.7*g(a,5.7)*g(v-438.,5.39)
    y+=1.76*g(a-22.,3.89)*g(v-430.,9.4)
    # Philtrum, cheek return, mouth corners and chin.
    y-=6.41*g(a,24.6)*g(v-463.,23.)
    y-=1.32*g(a-4.4,2.93)*g(v-452.,10.)
    y+=1.47*g(a,2.21)*g(v-452.,10.)
    y+=3.01*g(a-31.9,5.88)*g(v-471.,5.74)
    y+=1.82*g(a,17.)*g(v-493.,6.4)
    y-=.97*g(a,15.)*g(v-507.,10.8)
    return y
def depth(x,v):
    w,f,b,y,k=section(v)
    return y-(f+y)*max(0.,1.-(x/w)**2)**(k*.5)+planes(x,v)
def M(x,v,d=0.):return H(x,depth(x,v)-d,v)
def skin_color(x,v):
    a=abs(x)
    c=blend('ffdbc4','ef7069',.36*g(a-76.,43)*g(v-396,28))
    c=blend(c,'ff9582',.19*g(a-65.,33.)*g(v-408.,26.))
    c=blend(c,'cb5d52',.29*g(a,16.)*g(v-430.,11.))
    c=blend(c,'de725e',.27*g(a-19.,11.)*g(v-435.,9.))
    c=blend(c,'a74836',.69*g(a-61.,40.)*g(v-352.+.145*(a-62.),15.2))
    c=blend(c,'be4634',.32*g(a-63.,36.)*g(v-375.+.129*(a-62.),7.87))
    c=blend(c,'ee988c',.43*g(a,29.)*g(v-474.,14.))
    c=blend(c,'a94940',.57*g(a-29.,7.)*g(v-471.,5.))
    c=blend(c,'d7846b',.54*g(a-112.,20.)*g(v-368.,69.))
    c=blend(c,'a25244',.52*g(a-11.,5.3)*g(v-436.,4.3))
    c=blend(c,'ffd4b3',.09*g(a,14.)*g(v-397.,29.))
    c=blend(c,'f7a28c',.31*g(a-58.,32.)*g(v-382.+.126*(a-62.),5.14))
    c=blend(c,'f3a492',.28*g(a-73.,29.)*g(v-341.+.11*(a-64.),10.7))
    c=blend(c,'ffe9df',.42*g(a,3.8)*g(v-458.,6.4))
    hairline=245.+.011*x*x-10.*g(a-27.,22.)
    c=blend(c,'a95745',.52*smooth(hairline+22.,hairline-7.,v))
    return c
def sculpt():
    def point(a,v):
        w,f,b,y,k=section(v)
        x=w*sin(a)
        if cos(a)>0.:return M(x,v)
        return H(x,y+(b-y)*(-cos(a))**.877,v)
    def color(a,v,p):
        x=un(p).x
        return skin_color(x,v) if cos(a)>0. else 'efb7a4'
    aa=[spow(a,1.39)*pi*.5 for a in span(-1.,1.,84)]+span(pi*.5,pi*1.5,20)[1:-1]
    vv=sorted(set(list(section.t)+span(185,318,6)+span(325,400,13)+span(402,486,27)+[492,505,516]))
    skin('Facial planes').grid(aa,vv,point,color,'Head',loop=True,cap=True)
    for s in (1,-1):
        seq=cubic([(-21.,381.),(-17.,360.),(-3.,348.),(22.,342.),(38.,354.),
                   (40.,374.),(32.,392.),(20.,410.),(9.,424.),(-3.,428.),(-11.,419.),
                   (-14.,402.)],2,True)
        rings=[(.37,-14),(.91,-8.),(1.,-2.),(1.,3.),(.88,8.),(.75,8.9),
               (.66,4.2),(.59,2.),(.5,4.6),(.42,2.5),(.36,-1.1),(.13,-3.9)]
        def ear(u,k):
            y,z=u
            r,d=rings[k]
            a=mix(7.,y,r)
            v=mix(384.,z,r)
            return H(s*(128.+.416*a-.094*(v-385.)+d),a,v)
        def tint(u,k,p):return blend('ffcfb5','a04435',.62*g(k-10.,1.46)+.41*g(k-7.,1.27))
        skin('Auricle'+side(s)).grid(seq,range(len(rings)),ear,tint,'Head',loop=True,cap=True,flip=s<0)
        # Small line of warm reflected light inside each nostril.
        stroke=[]
        for k in tier(8):
            x=s*(6.75+10.15*k);v=437.97-1.04*k-2.4*sin(k*pi)
            stroke.append((*M(x,v,.891),Q*(.09+1.06*sin(k*pi)**.51)))
        face('Nostril'+side(s)).thread(stroke,'854333','Head',n=5,guide=Z,ratio=.58)
    face('Point of light').oval(M(-2.12,422.,.52),(.387,.21,.31),'fff4da','Head',8,4)
    face('Point of light').oval(M(-1.36,418.8,.52),(.235,.19,.22),'fff5e3','Head',7,3)

lid=Curve([(32.,375.35,375.45),(35.,369.2,375.5),(39.,363.68,376.2),(45.,358.,376.7),
           (53.,354.07,377.15),(62.,352.84,377.04),(72.,353.62,375.46),(81.,355.4,371.7),
           (88.,357.1,365.17),(92.,357.22,360.5),(95.,357.1,357.24)])
def shut(a):
    return 375.3+2.35*g(a-58.,21.)-17.93*smooth(58.,100.,a)
def openness(a):return max(.0,sin(pi*clamp((a-32.)/63.)))**.64
def dome(a,v):
    return .84+5.71*g(a-60.,34.)*g(v-363.5,23.5)
def gaze_surface(a,v):
    u,l=lid(a)
    exposure=smooth(30.,40.,a)*smooth(96.,87.,a)
    exposure*=smooth(u-8.,u-2.4,v)*smooth(l+3.4,l-.12,v)
    return mix(-3.65,dome(a,v),exposure)
def brow_shift(a,key):
    t=clamp((a-24.)/70.)
    return {'Worry':-12.9+20.7*t,'Surprise':-14.+4.*t,'Angry':13.32-22.5*t,'Smile':-2.02+2.32*t}.get(key,0.)
def blink_v(a,key,upper=True):
    top,low=lid(a)
    f=openness(a)
    if key=='Blink':return shut(a)
    if upper:return top+f*{'Smile':1.36,'Worry':-1.4,'Surprise':-4.37,'Angry':4.27-.19*(a-63.)}.get(key,0.)
    return low+f*{'Smile':-3.46,'Angry':-1.12,'Surprise':1.7}.get(key,0.)
feels=('Smile','Angry','Worry','Surprise','Blink')
def eyes():
    for s in (1,-1):
        suf=side(s)
        # The colored lens sits in a recessed socket under the eyelids.
        # Its moving lattice keeps UVs fixed and leaves the pupil circular.
        def lens(a,t,key=None):
            v=mix(344.8,381.7,t)
            x=a
            kx=clamp(min((a-29.)/19.,(98.-a)/21.))
            ky=clamp(min((v-344.8)/8.8,(381.7-v)/7.8))
            x+=kx*s*{'LookLeft':13.67,'LookRight':-13.67}.get(key,0.)
            v+=ky*{'LookUp':-5.26,'LookDown':6.03}.get(key,0.)
            return M(s*x,v,gaze_surface(x,v))
        def gaze(a,t,p):
            move={k:lens(a,t,k) for k in ('LookLeft','LookRight','LookUp','LookDown')}
            move['Blink']=p+Y*Q*5.51
            return move
        def lenscolor(a,t,p):
            v=un(p).z;top,bottom=lid(a)
            return blend('fffdf8','874242',.57*g(v-top+1.8,7.2)+.64*g(a-32.,6.54)+.46*g(a-94.,7.16))
        iris('Iris'+suf).grid(span(29.,98.,34),tier(20),lens,lenscolor,'Head',
                    uv=lambda u,t,p:(.5+s*(u-59.2)/85.5,.5-(un(p).z-363.88)/68.4),keys=gaze,flip=s<0)
        for up in [True,False]:
            def cover(a,t,k=None):
                b=blink_v(a,k,up)
                v=mix(b,325.2 if up else 392.5,t)
                d=(dome(a,v)+1.3+1.06*sin(t*pi))*smooth(.976,.235,t)
                d=d*smooth(27.2,40.,a)*smooth(99.,87.,a)-.54*smooth(.28,.99,t)-.41*(smooth(38,29,a)+smooth(88,98,a))
                if up:d+=.91*g(t-.32,.19)*openness(a)
                else:
                    # Let the lower lid approach the cheek tangentially.
                    v=mix(b,405.4,t)
                    d=(dome(a,v)+1.16+.48*sin(t*pi))*smooth(.97,.04,t)**2
                    d=d*smooth(27.2,40.,a)*smooth(99.,87.,a)-.19*t-.29*(smooth(38,29,a)+smooth(88,98,a))
                return M(s*a,v,d)
            def lids(a,t,p):return {key:cover(a,t,key) for key in feels}
            def tint(a,t,p):
                v=un(p).z
                return blend(skin_color(a,v),'af513d' if up else 'ca5948',.45*g(t,.18))
            face(('Upper lid' if up else 'Lower lid')+suf).grid(span(28.,99.,25),tier(9),cover,tint,'Head',
                                                     keys=lids,flip=(s<0)!=up)
        # Brushed kohl and a subtle fine crease.
        def liner(a,t,key=None):
            v=blink_v(a,key)
            wing=smooth(88.,105.,a)
            f=max(.014,sin(pi*clamp((a-31.6)/73.8)))**.62
            if key=='Blink':
                v-=6.1*wing
                w=3.82*f
            else:
                v-=3.9*wing+1.15*wing**4
                w=(3.36+2.15*smooth(59.,91.,a))*f
            v+=.63-t*w
            return M(s*a,v,dome(a,v)+2.67+1.44*sin(t*pi)+2.7*wing)
        face('Winged upper lash'+suf).grid(span(31.8,105.1,27),[0.,.36,.7,1.],liner,'321817','Head',
                        keys=lambda a,t,p:{k:liner(a,t,k) for k in feels},flip=s>0)
        for up in (True,False):
            def line(a,t,key=None):
                v=blink_v(a,key,up)
                w=openness(a)
                v+=(t*.73-8.88)*w if up else (.43+t*1.14)*w
                return M(s*a,v,dome(a,v)+3.43)
            face(('Lid fold' if up else 'Lower lashes')+suf).grid(span(32.5,94.5,22),[-.56,.56],line,'a9523e' if up else '752f2b','Head',keys=lambda a,t,p:{k:line(a,t,k) for k in feels},flip=s<0)
        for j,start in enumerate([40,46,51,56,61,66,71,76,80,84,88,91,94]):
            def fan(t,u,key=None):
                a=start+(.84+j*.75)*u
                length=5.8+.8*cos(j*4.6)+2.78*g(j-8.,3.11)
                v=blink_v(start,key)-1.56+length*(.53*u+.47*u*u)*(1. if key=='Blink' else -.73)
                x=a+(.46+.63*j/12.)*t*(1.-u*.95)
                return M(s*x,v,dome(x,v)+3.69+u*7.46)
            face('Fanned lashes'+suf).grid([-1.,1.],[0,.41,.73,1.],fan,'361b19','Head',keys=lambda t,u,p:{k:fan(t,u,k) for k in feels},flip=s<0)
        for j,start in enumerate([48,55,62,69,75,79,83,87,90]):
            def lower(t,u,key=None):
                x=start+u*(1.+.45*j)+t*(.45+.039*j)*(1.-u*.94)
                v=blink_v(start,key,False)+.21+u*(1.59+.25*j)+.26*sin(pi*u)
                return M(s*x,v,dome(x,v)+3.11+u*.64)
            face('Lower fringe'+suf).grid([-1.,1.],[0.,.48,1.],lower,'9f5b4b','Head',keys=lambda t,u,p:{k:lower(t,u,k) for k in feels},flip=s<0)
        arch=Curve([(23.,337.8,.16),(27.,335.,2.47),(35.,332.5,4.14),(47.,329.2,4.66),
                    (65.,326.,4.06),(79.,324.9,3.31),(91.,326.2,1.43),(100.,329.6,.08)])
        def brow(a,t,key=None):
            v,w=arch(a)
            v+=1.6+t*w*.89+brow_shift(a,key)+.66*s*sin(a*.038)
            return M(s*a,v,2.02-.33*t*t)
        def bcolor(a,t,p):
            return blend('4c3431','cc9780',.83*g(a-23.,13.14)+.48*t*t+.11*g(a-40.,17.))
        face('Brows'+suf).grid(arch.sample(2),[-1.,-.29,.4,1.],brow,bcolor,'Head',
              keys=lambda a,t,p:{k:brow(a,t,k) for k in feels[:-1]},flip=s<0)

        for i,x in enumerate([24.,26.5,28.75,31.6,34.,36.5,39.,41.8,44.2,47.,50.5,54.8,57.5,61.,66.,71.,75.,81.,85.]):
            def filament(k,u,key=None):
                a=x+(5.3+.23*i+.52*sin(1.14*i))*u-.42*k*sin((.13+.79*u)*pi)
                v,w=arch(a)
                z=v+1.6+.89*w*(.87-1.95*u+.13*cos(i*2.1))-.88*sin(u*pi)+brow_shift(a,key)+.66*s*sin(a*.038)
                return M(s*a,z,2.42)
            face('Brow filaments'+suf).grid([-1.,1.],[0.,.37,.71,1.],filament,
              lambda k,u,p:blend('543c36','c18771',.21*(1.-u)+.47*g(i,4.)+.18*cos(i*5.)), 'Head',
              keys=lambda k,u,p:{m:filament(k,u,m) for m in feels[:-1]},flip=s>0)

def lips():
    moods=('Smile','Worry','Angry','MouthOpen')
    def edge(x,key):
        a=abs(x)/32.8
        v=471.41-.934*a+.43*cos(x*.306)-.53*g(a-.799,.18)
        if key=='Smile':v-=7.14*a**1.92
        if key=='Worry':v+=4.83*a**1.58
        if key=='Angry':v+=2.41*a**2.
        return v
    def lip(x,t,key=None):
        a=abs(x)/32.8
        h=max(.002,1.-a**1.92)
        width=13.6 if t>0 else 8.32+2.89*g(abs(x)-8.4,5.94)
        v=edge(x,key)+t*width*h
        if key=='MouthOpen':v+=h*(9.7 if t>0 else -2.1)
        if key=='Smile':x*=1.113
        d=(5.07+3.49*sin(pi*(.089+.844*abs(t))))*(1.-abs(t)**2.76)*h+.38
        return M(x,v,d)
    for s in (-1,1):
        def color(x,t,p):
            if s<0:q=blend('b44e49','eb8976',.71*sin(pi*abs(t)))
            else:q=blend('da594f','f9ab97',smooth(0.,.91,t))
            return blend(q,'f4a598',.48*smooth(.74,1,abs(t))+.28*(abs(x)/33.)**2)
        face('Lower lip' if s>0 else 'Upper lip').grid(span(-32.75,32.75,32),span(s*.012,s,6),lip,color,'Head',
             keys=lambda x,t,p:{k:lip(x,t,k) for k in moods},flip=s<0)
    def opening(x,t,key=None):
        v=edge(x,key)
        f=max(.0,1.-(x/32.8)**2)
        v+=(t-.5)*1.52
        if key=='MouthOpen':v+=mix(-2.12,9.9,t)*f
        if key=='Smile':x*=1.113
        d=1.27+5.47*f
        return M(x,v,d)
    face('Parted lips').grid(span(-32.7,32.7,32),[0.,.22,.51,.79,1.],opening,'7c332b','Head',
             keys=lambda x,t,p:{k:opening(x,t,k) for k in moods})
    # Pinpoints of reflected light on the curved lower lip.
    for i,(x,w,t) in enumerate([(-8.1,1.61,.40),(-3.04,2.25,.44),(1.82,.84,.39),(6.73,1.91,.36)]):
        def glint(a,b,key=None):
            return lip(x+w*a,t+.046*b*(1.-a*a*.95),key)-Y*.21
        face('Lip lustre').grid([-1.,-.49,.21,.79,1.],[-1.,1.],glint,
           'ffd2bb' if i==1 else 'ffb59d','Head', keys=lambda a,b,p:{k:glint(a,b,k) for k in moods})
    def tooth(a,t,key=None):
        p=opening(a,.17*t+.035,key)
        if key=='MouthOpen':p.y-=Q*1.93
        else:p.y+=Q*.83
        return p
    face('Upper teeth').grid(span(-14.2,14.2,14),[0.,1.],tooth,'ebc8b5','Head',keys=lambda a,t,p:{k:tooth(a,t,k) for k in moods})
def build():
    sculpt()
    eyes()
    lips()
