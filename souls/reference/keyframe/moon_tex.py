import numpy as np,sys
from PIL import Image,ImageFilter
r=np.random.default_rng(5);N=1024;a=np.zeros((N//2,N))
for i in range(7):
    k=5*2**i; a+=np.asarray(Image.fromarray(r.random((k,k*2)).astype('f4')).resize((N,N//2),Image.BICUBIC))/1.7**i
a=(a-a.min())/np.ptp(a); m=.62+.38*np.clip((a-.38)*3.2,0,1); Image.fromarray((np.dstack([m,m*.99,m*.96])*255).astype('u1')).save(sys.argv[1])
