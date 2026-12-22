"""Crossed jacket, lined skirt, folded sleeves and restrained embroidery."""
from geometry import *

BLUE='a4b4d2'
LIGHT='b7c6e3'
BLUE2='7489b2'
IVORY='ffebdb'
SASH='52698d'

def flowers(name,loc,binding,stems,blossoms,buds):
    """Lay an appliqué over a curved pattern with the underlying rig weights."""
    thread=trim(name)
    def pos(x,y,d):return loc(x,y,d)
    for line in stems:
        seq=cubic(line,3)
        thread.thread([(*pos(x,y,.84),max(.03,r)) for x,y,r in seq],
                      'f8dec4',lambda u,j,p:binding(*seq[j][:2]),n=4)
    # Pressed five-lobed rosettes have a small return at the vein of each petal.
    for x,y,r,theta in blossoms:
        for a in turn(5,theta):
            def xy(k,t):
                w=k*r*sin(pi*(.046+.927*t))**.57*.48
                l=r*(.055+.983*t)
                return x+cos(a)*l-sin(a)*w,y+sin(a)*l+cos(a)*w
            def pt(k,t):return pos(*xy(k,t),1.06+r*(.115*t+.062*abs(k)+.047*sin(pi*t)))
            def tint(k,t,p):return blend('f2c9b9','fff6e7',.25+.63*t+.119*(k+1))
            thread.grid([-1,0,1],[0,.42,.786,1],pt,tint,lambda k,t,p:binding(*xy(k,t)))
        # Separate golden stamen on the surface.
        metal(name).oval(pos(x,y,1.8),(.181*r,.181*r,.18*r),'e9b561',binding(x,y),6,3)
    for x,y,r,a in buds:
        def xy(k,t):
            w=k*r*.51*sin(pi*(.025+.95*t))**.66
            l=t*r
            return x+cos(a)*l-sin(a)*w,y+sin(a)*l+cos(a)*w
        thread.grid([-1,0,1],[0,.41,.75,1],lambda k,t:pos(*xy(k,t),1.15+.42*sin(t*pi)*(1-.64*abs(k))),
                    lambda k,t,p:blend('ebc7b4','fff1db',t),lambda k,t,p:binding(*xy(k,t)))

def bodice():
    # Trunk assembled from sections measured between front and profile studies.
    shape=Curve([(181,17,17,18,1),(190,29,23,23,0),(196,42,29,29,1),
                 (203,56,32,33,1),(213,65,36,37,1.8),(224,62,39,37,1.),
                 (239,54,47,36,-.5),(254,52,51,35,-1.6),(269,49,49,33,-1),
                 (282,46,44,31,-1),(291,43,40,31,0),(301,38,36,29,0),(320,38,33,29,0)])
    def body(a,v):
        w,f,b,y=shape(v)
        y+=1.69*sin(14*a+v*.047)*smooth(233,292,v)
        wing=abs(atan2(sin(a),cos(a)))
        y+=2.41*g(wing-1.13+(v-223)*.006,.102)*g(v-231,26)
        y-=1.73*g(wing-1.04+(v-223)*.006,.11)*g(v-234,28)
        va=v+24.*smooth(213.,181.,v)*g(atan2(sin(a),cos(a)),.47)
        return V((w*sin(a),y-(f if cos(a)>0 else b)*spow(cos(a),.84),va))
    def front(x,v):
        w,f,b,y=shape(v)
        if abs(x)>=w:return y
        return body(asin(clamp(x/w,-.999,.999)),v).y
    def wt(a,v,p):
        if v>234:return weights('Chest','Spine',smooth(252,308,v))
        return weights('Chest','Clavicle'+side(p.x),smooth(26,61,abs(p.x))*.68)
    def pigment(a,v,p):
        q=blend(BLUE,LIGHT,.4*g(v-217,23))
        q=blend(q,'7385a6',.32*g(v-291,12)+.33*g(abs(p.x)-51.,9.)*g(v-247,55))
        q=dye(q,1.+.036*sin(14*a+.05*v))
        if cos(a)>.7 and abs(p.x)<9.6 and v<202.:return 'f7c8af'
        return q
    fabric('Jacket').grid(turn(40),shape.sample(2),body,pigment,wt,
                          uv=lambda a,v,p:(a*1.25,v/45),loop=True,wrap_uv=tau*1.25,cap=True)
    trim('Center back seam').thread([(*body(pi,v),.46) for v in span(184,298,13)],'8898b6',wt,n=5)
    # Each section fixes the throat edge and the outermost fold independently.
    collar=[(0,18,161,0,29,189),
            (10,16,162,16,26.4,190),(17,10,165,26,17,192),
            (19.45,-.3,168,31,4,196),(18.9,-11.1,172.8,33.5,-11.,201),
            (15.9,-18.1,180,34,-22.,208),(10.35,-22.3,190,32.,-27.,217.),
            (3.8,-26.8,200.2,28.9,-32,225.),(-4.5,-32,212.,24.,-35,236.),
            (-11.7,-39.,224.6,17.,-39.,248.),(-19.5,-45.,239.5,9.5,-44.,260.),
            (-26.3,-48.,253.4,1.5,-48.,273.),(-31.8,-45.,267.,-7.2,-44.,285.),
            (-34.,-43.,280.,-14.5,-42.,295.),(-35.5,-39.,299.,-20.4,-39.,308.)]
    strips=cubic(collar,2)
    for s in [-1,1]:
        a=side(s)
        def collarpoint(u,j):
            x0,y0,z0,x1,y1,z1=strips[j]
            x=mix(x0,x1,u)
            z=mix(z0,z1,u)
            y=mix(y0,y1,u)
            if j>=7:
                y=mix(y,front(x,z)-1.13,smooth(7.,12.,j))
                if s>0:y-=1.71*smooth(9.,14.,j)*smooth(25.,20.,j)
                if s<0:y+=11.5*smooth(16.,20.,j)
                y+=6.7*smooth(286.6,292.,z)
            normal=V((sin(pi*min(1.,j/11)),cos(pi*min(1.,j/11)),.0))
            lip=.73*g(u-.075,.052)+1.13*g(u-.53,.055)+1.*g(u-.94,.061)+.4*sin(u*pi)
            lip-=4.75*(smooth(1.,1.052,u)+smooth(.0,-.05,u))
            return right(V((x,y,z))+normal*lip,s)
        us=[-.055,0,.018,.065,.091,.119,.147,.373,.465,.483,.495,.54,.592,.86,.915,.955,.99,1.,1.053]
        def ccolor(u,j,p):
            if u<.12:return blend('ffe9d8','cf9c8d',g(u-.117,.021)*.57)
            if u<.49:return blend('fff1e2','ca9786',.54*g(u-.485,.036)+.29*g(u-.13,.039))
            return blend('b7caeb','758bad',.46*g(u-.498,.023)+.69*g(u-1.,.044))
        fabric('Cross collar'+a).grid(us,range(len(strips)),collarpoint,ccolor,lambda u,j,p:wt(0,p.z,p),
                    uv=lambda u,j,p:(u*.644,j*.165),flip=s<0)
        for u,c,r in [(.02,'fff8e8',.54),(.51,'e0d5cf',.425),(.946,'d7deeb',.395),(.992,'7790b1',.37)]:
            seq=[(*collarpoint(u,j),r) for j in range(len(strips))]
            trim('Collar piping'+a).thread(seq,c,lambda u,j,p:wt(0,p.z,p),n=4,guide=X)
    # Overlap hidden by the high sash.
    girdle=Curve([(285.5,44.1,46.7,32.),(287.,46.4,48.,34.),(290.,45.9,47.5,34.),
                  (292.,44.,46.75,34.),(293.,44.,46.8,34.),(296.,42.4,45.8,33.),
                  (300.,41.25,44.6,32.),(304.,41.3,44.4,32.),(305.5,42.5,45.4,33.2),
                  (309.3,42.7,45.8,33.4),(312.,42.3,45.2,33.),(313.,41.8,44.4,32.5),
                  (317.,41.92,43.8,32.7),(320.,42.8,44.3,33.7),(322.,42.3,44.,33.)])
    def waist(a,v):
        w,f,b=girdle(v)
        return V((w*sin(a),-(f if cos(a)>0 else b)*spow(cos(a),.89),v))
    def s_color(a,v,p):
        if v<=290:return 'c3bfd0'
        if v<293:return '425775'
        if 305.5<=v<=312:return 'e6d5bd' if v<311 else 'b6a596'
        return blend('506584','263954',.34*g(v-302,3)+.52*g(v-314,3.5)+.53*g(v-322,1.1))
    fabric('Sash').grid(turn(42),girdle.sample(1),waist,s_color,'Spine',
                        uv=lambda a,v,p:(a*1.6,v/27.),loop=True,wrap_uv=tau*1.6)
    for z,c,r in [(290.5,'cab8a3',.59),(293.2,'7991ad',.4),(305.5,'c4ac8f',.64),(309.8,'f4deba',.52),
                  (312.3,'b49678',.46),(319.7,'6e87ab',.46)]:
        trim('Sash bindings').thread([(*waist(a,z),r) for a in turn(40)],c,'Spine',n=4,loop=True,guide=Z,follow=.65)
    # Repeated cloud motif on the narrow brocade ribbon.
    for z,sgn in [(302.,1.),(315.,-1.)]:
        def wave(a,t):
            v=z-sgn*(1.4*cos(a*24)+.6*cos(a*48))+t*.61
            p=waist(a,v)
            return p+V((sin(a),-cos(a),0))*.39
        trim('Woven clouds').grid(turn(240),[-1.,1.],wave,'9da9b9','Spine',loop=True)
    metal('Clasp rim').oval((0,-46.2,308.6),(11.1,3.0,9.3),'e1b779','Spine',22,7)
    stone('Clasp').oval((0,-48.06,308.6),(9.72,3.27,7.81),
                        lambda u,v,p:blend('cad9c4','91b2ae',.23+.31*sin(v)+.18*cos(2*u)),'Spine',22,8)
    metal('Clasp lip').thread([(10.04*cos(a),-48.4,308.6+8.15*sin(a),.713) for a in turn(28)],'f3cf8c','Spine',6,loop=True,guide=Y)

def skirts():
    # The folds change width as well as phase. Fewer seen edge-on than head on.
    section=Curve([(0.,36.,31.,-3.,1.),(.013,38.,32.,-3.,1.9),(.05,45.,37.,-3.,3.2),
                   (.117,53.,43.,-2.,4.),(.227,63.,52.,-.5,4.3),(.37,72.,60.,2.,5.4),
                   (.6,93.,79.,10.,7.),(.795,113.,100.,16.,8.35),(.925,128.,115.,21.,11.2),
                   (1.,135.,126.,22.,13.1)])
    def drape(a,t,cream=False):
        w,h,y,f=section(t)
        q=a+.026*sin(5*a+3*t)+.036*t*sin(a*2.3+1.1)*sin(a)
        if cream:q+=.063
        folds=sin(15*q+.15*sin(9*q)-.46*t)+.33*sin(29*q+.71)+.15*cos(21*q+.72*t)
        # Draw the paired front pleats out from a single deep central tuck.
        near=abs(atan2(sin(a),cos(a)))
        u=near+.027*t
        core=.63-1.27*g(u-.188,.053)-1.22*g(u-.044,.044)+.162*g(u-.348,.103)
        core-=1.16*g(u-.474,.065)+.53*g(u-.398,.081)+.88*g(u-1.,.064)
        core+=.33*g(u-.614,.141)-.29*g(u-.892,.236)+.18*sin(u*12.1+t*1.2)
        folds=mix(folds,core,smooth(1.28,1.03,near))
        rr=f*folds
        if cream:
            w*=.877;h*=.859;rr*=.603
        x=(w+rr*mix(.28,1.,smooth(.92,1.33,near)))*sin(a)
        y=y-(h+rr)*cos(a)+4.6*smooth(.6,1.,t)
        top=315 if not cream else 352.
        end=818.2-30.4*abs(sin(a))**1.16+2.*cos(a*2.6)*sin(a)+2.05*sin(q*9.-.5)+2.63*folds+5.*cos(a)
        if cream:end=832.3-14.2*abs(sin(a))**1.52+2.*sin(a*7)+1.51*folds+9.*smooth(.65,-.84,cos(a))
        v=mix(top,end,t)
        return V((x,y,v))
    def weight(a,t,p):
        if t<.12:return weights('Spine','Skirt',smooth(.011,.115,t))
        lr=weights('Hem_R','Hem_L',smooth(-81.,81.,p.x))
        return wmix('Skirt',lr,smooth(.345,.955,t)*.937)
    us=turn(144,-pi)
    ts=sorted(set(section.sample(2)+[.03,.955,.975,.987,.991,.996,.999]))
    def silk(a,t,p):
        x=abs(atan2(sin(a),cos(a)))
        k=.33*g(x-.033,.06)+.24*g(x-.191,.045)+.33*g(t-.014,.051)+.13*g(t-.71,.36)
        color=blend(BLUE,'647eab',k)
        color=blend(color,'d2d9e9',.53*smooth(.959,1.,t))
        if x<1.13:
            k=.22*g(x-.02,.053)+.18*g(x-.17,.06)+.21*g(x-.432,.061)+.15*g(x-.985,.072)
            color=dye(color,1.-k+.068*g(x-.612,.08))
        return dye(color,1.+.083*sin(15*a-.11*t))
    fabric('Blue skirt').grid(us,ts,drape,silk,weight,
              uv=lambda a,t,p:((a+pi)*15/tau,p.z/50),loop=True,wrap_uv=15)
    def underskirt(a,t):return drape(a,t,True)
    fabric('Inner skirt').grid(turn(84),section.sample(1),underskirt,
             lambda a,t,p:blend('f6e5d7','cfb8ae',.54*(1.-smooth(.873,.998,t))),weight,
             uv=lambda a,t,p:(a*14/tau,p.z/47),loop=True,wrap_uv=14)
    for cream in (False,True):
        func=underskirt if cream else drape
        count=84 if cream else 144
        c='f7dfc9' if cream else 'ced9e9'
        fabric('Rolled hem').grid(turn(count,-pi if not cream else 0.),[0,1,2,3],
          lambda a,k:func(a,1.)+V((-sin(a),cos(a),0.))*[0.,.95,1.7,2.25][k]+Z*[0.,-.13,-1.26,-5.62][k],
          lambda a,k,p:dye(c,1.-k*.088),lambda a,k,p:weight(a,1.,p),loop=True)
    # Fine pale edge along each of the front pleats.
    for s in (1,-1):
        def fold(u,t):
            a=s*(.213+u/(39.+89.*t)-.026*t)
            return drape(a,t)+V((sin(a),-cos(a),0))*.57
        trim('Pleat edge'+side(s)).grid([0.,1.32],ts,fold,'c6d0e5',weight,flip=s>0)
        # Map the embroidery to the actual tessellated pattern.
        def map_to_skirt(x,y):
            t=.642+y/490.
            a=s*(.568+x/157.-.015*(t-.87))
            return a,t
        def loc(x,y,d):
            a,t=map_to_skirt(x,y)
            i=clamp(bisect.bisect_right(us,a)-1,0,len(us)-2)
            j=clamp(bisect.bisect_right(ts,t)-1,0,len(ts)-2)
            i=int(i);j=int(j)
            x=(a-us[i])/(us[i+1]-us[i]);y=(t-ts[j])/(ts[j+1]-ts[j])
            def lerp(row):
                return mix(drape(us[i],ts[row]),drape(us[i+1],ts[row]),x)
            p=mix(lerp(j),lerp(j+1),y)
            return p+V((sin(a),-cos(a),-.167))*d
        def bind(x,y):
            a,t=map_to_skirt(x,y)
            return weight(a,t,drape(a,t))
        flowers('Plum branch'+side(s),loc,bind,
            [[(-2.,5.,.26),(2.,26.,.65),(1.,51.,.78),(4.,68.,.87),(17.,88.,.86),(19.,109.,.81),(32.,128.,.86),(46.,143.,.52)],
             [(17.,89.,.65),(28.,88.,.51),(38.,82.,.19)],[(28.,123.,.56),(17.,120.,.44),(11.,113.,.1)]],
            [(1.,26.,5.25,.12),(1.,53.,9.06,.43),(16.,86.,6.48,.16),(21.,111.,10.7,.51),(36.,132.,5.68,.02)],
            [(-2.,8.,6.,-1.88),(2.,38.,9.,-.67),(3.,66.,8.7,-2.85),(11.,78.,11.,-.92),(31.,86.,8.,-.64),
             (18.,101.,9.,-2.5),(12.,115.,6.6,-2.02),(28.,123.,8.,-.88),(38.,136.,7.5,2.72)])

def sleeves():
    """Sections are center and two half axes. Increasing eccentricity opens the cuff."""
    # Upper sleeve ends in a loose folded return over the elbow.
    upper=[(48,2,205, 5,-7,-3, 7,6,0),
           (51,1,209, 12,-14,-7, 9,14,0),
           (53,1,219, 18,-22,-9,14,19,0),
           (57,1,234, 20,-24,-9,17,21,0),
           (63,0,252, 21,-26,-11,17,22,0),
           (70,0,272, 22,-28,-13,17,22,0),
           (77,-1,295, 24,-30,-19,19,25,0),
           (82,-2,312, 25,-29,-26.,20,25,-1.),
           (82.75,-2,319, 26,-28,-30.,20,25,-1.),
           (83.5,-2,324, 27,-29,-32.,20,26,-1.),
           (83.8,-2,326, 26.4,-28.6,-32.,19.8,25.6,-1.),
           (84.4,-2,325, 25.6,-27.4,-31.5,19.,25.,-1.),
           (84.4,-2,321, 24.,-26.,-30.,18,23.8,-1.)]
    under=[(72,-2,278,12,-16,-10,11,15,0),
           (78,-3,290,15,-19,-16,14,18,0),
           (84,-4,310,19,-23,-20,16,21,0),
           (92,-6,329,21,-24.6,-21,17,21,0),
           (102,-8,357,22.5,-26,-28,18.5,24,0),
           (107,-10,387,25,-30,-37,20,26,-1),
           (110,-10,413,25,-33,-47,21,26,-2),
           (112,-10,431,25,-35,-53,21,26,-2),
           (113,-9,442,25,-36,-57,22,27,-2),
           (114,-8,453,25,-37,-61,22.4,28.,-2),
           (114.5,-8,459,25,-37,-63,22.4,28.4,-2),
           (115,-8,461,25,-37,-63,22.4,28.4,-2),
           (115.2,-8,462.5,24.4,-36.5,-63,22.,28.3,-2),
           (115.3,-8,461.5,24.,-35.7,-62,21.3,27.9,-2),
           (115.,-7,458.,23.,-34.7,-60.9,20.6,26.6,-2)]
    lining=[(112,-9,436,22,-32,-55,19,26,-2.2),
            (114,-8,451,23,-34,-60,20,26,-1.8),
            (115,-7,462,23,-34,-63,20.1,26.3,-1.5),
            (116,-6,470,23,-34,-65.8,20.3,26.6,-1.2),
            (117,-5,481,23,-34,-70.,20.7,26.8,-1.),
            (118,-4,490,23,-34,-73.,21.,27.1,-1.),
            (118.5,-4,493,23,-34,-74.,21.2,27.4,-1.),
            (118.7,-4,495,22.5,-33.6,-74.,21.,27.,-1.),
            (118.6,-4,495.,21.8,-33.1,-73.9,20.4,26.4,-1.),
            (118.4,-4,493,21.35,-32.4,-73.,19.9,25.9,-1.),
            (117,-4,484,20.8,-31.8,-69.,19.5,25.6,-1.),
            # Return the lining into the cuff before the elbow fold.
            (116,-6,469,18.7,-29.1,-61.2,17.9,23.3,-1.2),
            (115,-7,455,17.8,-26.9,-52.2,16.3,21.2,-1.4),
            (112,-9,437,16.,-24.,-41.,14.,19.,-1.4),
            (110,-10,413,13.,-19.,-28.,12.,16.,-1.2)]
    for s in (1,-1):
        suffix=side(s)
        for zone,pattern in enumerate([upper,under,lining]):
            curve=Curve([(j,*p) for j,p in enumerate(pattern)])
            def position(a,j):
                values=curve(j)
                c,u,v=[V(values[k:k+3]) for k in [0,3,6]]
                fold=1.+.034*sin(4*a+.21*j)+.026*sin(7*a-.12*j)+.021*cos(3*a+j*.16)
                if zone==0:
                    fold+=.053*cos(5*a+.41*j)*g(j-4.,2.76)
                    fold-=.116*g(a+.81-.085*j,.248)*g(j-4.14,2.13)
                    fold+=.064*g(a+1.06-.085*j,.258)*g(j-4.78,2.36)
                    fold-=.067*g(a-1.51+.071*j,.252)*g(j-4.3,2.5)
                if zone==1:
                    fold+=.051*sin(3*a-.59*j)*g(j-4.7,1.67)
                if zone==2:fold=min(1.,fold)*.962
                if zone!=0:fold-=.019*g(cos(a)+.69,.32)*sin(8.*a+.21*j)
                extra=V((10.1,-4.25,-3.8))*smooth(-.3,1.,cos(a))*smooth(332.,455.,c.z)
                return right(c+fold*(cos(a)*u+sin(a)*v)+extra,s)
            def weight(a,j,p):
                fore='Forearm'+suffix;arm='UpperArm'+suffix
                if zone==0:
                    amount=smooth(40.,75.,abs(p.x))
                    anchor=weights('Chest','Clavicle'+suffix,.65)
                    return wmix(anchor,arm,smooth(204.,256.,p.z)*.629+amount*.371)
                if zone==1:t=smooth(.1,4.85,j)
                else:t=1.
                upper_weight=weights(arm,fore,t)
                reach=smooth(349.,454.,p.z)
                fall=smooth(.977,-.437,cos(a))
                return wmix(upper_weight,'Cuff'+suffix,reach*fall)
            def color(a,j,p):
                if zone==2:
                    q=blend('ffecda','bea394',.69*smooth(7.4,14.,j)+.34*g(j-1.,1.71))
                    return dye(q,1.+.042*cos(4*a+j*.187))
                q=blend(BLUE,BLUE2,.58*g(j-(1. if zone==1 else 0),2.39))
                if zone==0:
                    q=blend(q,'dae3ed',.39*g(j-9.5,.79))
                    q=blend(q,'697fa5',.71*smooth(10.,12.,j))
                else:
                    q=blend(q,'dae3ed',.47*g(j-11.,.74))
                    q=blend(q,'647899',.66*smooth(11.6,14.,j))
                return dye(q,1.+.047*sin(4*a+.21*j))
            name=['Outer sleeve','Long sleeve','Cream lining'][zone]+suffix
            angles=turn(28,-pi)
            rows=curve.sample(2) if zone!=2 else curve.sample(1)
            fabric(name).grid(angles,rows,position,color,weight,
                uv=lambda a,j,p:((a+pi)*6/tau,p.z/41.+.031*j),loop=True,wrap_uv=6.,flip=s<0)
            j=[9.55,11.35,6.65][zone]
            trim(name+' piping').thread([(*position(a,j),.61) for a in angles],'fff0e2' if zone==2 else 'd2ddec',
                               lambda u,i,p:weight(angles[i],j,p),n=4,loop=True)
            if zone==1:
                def theta(x,y):return x/60.,8.78+y/8.6
                def place(x,y,d):
                    a,j=theta(x,y)
                    p=position(a,j)
                    du=position(a+.008,j)-p
                    dv=position(a,j+.014)-p
                    n=unit(du.cross(dv))*s
                    return p+n*d
                def bind(x,y):
                    a,j=theta(x,y)
                    return weight(a,j,position(a,j))
                flowers('Cuff blossoms'+suffix,place,bind,
                  [[(-115.,-6.,.13),(-87.,-8.,.84),(-61.,-14.,.72),(-39.,-11.,.62),(-19.,-7.,.72),
                  (0.,-12.,.72),(31.,-15.,.76),(54.,-10.,.65),(76.,-8.,.74),(96.,-16.,.16)]],
                  [(-83.,-9.,6.6,.35),(-51.,-13.,9.16,-.34),(-22.,-7.,6.,.13),(4.,-12.,8.8,.29),
                   (36.,-14.,6.75,.12),(62.,-9.,8.68,.22)],
                  [(-106.,-7.,7.9,-2.1),(-74.,-11.,8.7,-.88),(-64.,-13.,7.3,2.37),(-40.,-11.,6.8,1.12),
                   (-32.,-9.,8.2,-1.95),(-12.,-8.,6.,1.84),(18.,-15.,7.6,1.16),(26.,-14.,9.,-1.92),
                   (48.,-11.,7.6,-.86),(75.,-8.,8.,.86),(84.,-12.,6.9,-2.03)])
def build():
    skirts()
    bodice()
    sleeves()
