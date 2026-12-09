"""icon/i*.png 로 실행 파일 아이콘 리소스(launcher/rsrc_windows_amd64.syso)를 만듭니다. PNG는 icon.svg를 rsvg-convert로 변환해 만듭니다."""
import os, struct
from PIL import Image
os.chdir(os.path.dirname(os.path.abspath(__file__)))
sizes=[256,128,64,48,32,24,16]
def dib(img):
    img=img.convert('RGBA'); w,h=img.size
    hdr=struct.pack('<IiiHHIIiiII',40,w,h*2,1,32,0,0,0,0,0,0)
    px=img.tobytes('raw','BGRA'); rows=[px[y*w*4:(y+1)*w*4] for y in range(h)][::-1]
    maskrow=((w+31)//32)*4
    return hdr+b''.join(rows)+b'\x00'*maskrow*h
images=[]
for s in sizes:
    data=open(f'i{s}.png','rb').read() if s==256 else dib(Image.open(f'i{s}.png'))
    images.append((s,data))
grp=struct.pack('<HHH',0,1,len(images))
for i,(s,d) in enumerate(images):
    grp+=struct.pack('<BBBBHHIH',0 if s>=256 else s,0 if s>=256 else s,0,0,1,32,len(d),i+1)
leaves=[(3,i+1,d) for i,(s,d) in enumerate(images)]+[(14,1,grp)]
types=[3,14]
def rdir(n): return struct.pack('<IIHHHH',0,0,4,0,0,n)
# layout offsets
root=0; off=16+8*len(types)
type_off={}
for t in types:
    type_off[t]=off; n=len([l for l in leaves if l[0]==t]); off+=16+8*n
name_off={}
for l in leaves:
    name_off[(l[0],l[1])]=off; off+=16+8
data_entry_off={}
for l in leaves:
    data_entry_off[(l[0],l[1])]=off; off+=16
data_off={}
for l in leaves:
    off=(off+7)&~7; data_off[(l[0],l[1])]=off; off+=len(l[2])
total=(off+7)&~7
buf=bytearray(total)
def put(o,b): buf[o:o+len(b)]=b
put(0,rdir(len(types)))
for i,t in enumerate(types): put(16+8*i,struct.pack('<II',t,0x80000000|type_off[t]))
for t in types:
    ls=[l for l in leaves if l[0]==t]; put(type_off[t],rdir(len(ls)))
    for i,l in enumerate(ls): put(type_off[t]+16+8*i,struct.pack('<II',l[1],0x80000000|name_off[(l[0],l[1])]))
relocs=[]
for l in leaves:
    k=(l[0],l[1]); put(name_off[k],rdir(1)); put(name_off[k]+16,struct.pack('<II',0x0409,data_entry_off[k]))
    put(data_entry_off[k],struct.pack('<IIII',data_off[k],len(l[2]),0,0)); relocs.append(data_entry_off[k])
    put(data_off[k],l[2])
# COFF
nrel=len(relocs)
sec_data_ptr=20+40; reloc_ptr=sec_data_ptr+total; sym_ptr=reloc_ptr+10*nrel
hdr=struct.pack('<HHIIIHH',0x8664,1,0,sym_ptr,1,0,0x0004)
sec=struct.pack('<8sIIIIIIHHI',b'.rsrc\0\0\0',0,0,total,sec_data_ptr,reloc_ptr,0,nrel,0,0x40000040)
rel=b''.join(struct.pack('<IIH',o,0,3) for o in relocs)
sym=struct.pack('<8sIhHBB',b'.rsrc\0\0\0',0,1,0,3,0)
out=hdr+sec+bytes(buf)+rel+sym+struct.pack('<I',4)
open('../launcher/rsrc_windows_amd64.syso','wb').write(out); print(len(out))
