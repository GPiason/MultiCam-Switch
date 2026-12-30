import struct
def resource(kind,idx,blob):
 hdr=kind+struct.pack('<HH',65535,idx)
 hdr+=b'\0'*(-len(hdr)%4)
 return struct.pack('<II',len(blob),24+len(hdr))+hdr+struct.pack('<IHHII',0,0x30 if idx else 0,0,0,0)+blob+b'\0'*(-len(blob)%4)
open('duo.res','wb').write(resource(struct.pack('<HH',65535,0),0,b'')+resource('IMPT\0'.encode('utf-16le'),1000,struct.pack('<HI',0,0x47504432)))
