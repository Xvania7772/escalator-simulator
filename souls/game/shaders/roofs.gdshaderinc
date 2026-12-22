// Крыши: x, z, cos, sin и полудлина, полуширина, высота карниза. Под ними осадков нет.
uniform vec4 roofs[12]; uniform vec4 rdim[12];
bool under(vec3 p){ for(int i=0;i<12;i++){ if(rdim[i].x<=0.0) break; vec2 d=p.xz-roofs[i].xy; vec2 q=vec2(d.x*roofs[i].z-d.y*roofs[i].w,d.x*roofs[i].w+d.y*roofs[i].z); if(abs(q.x)<rdim[i].x&&abs(q.y)<rdim[i].y&&p.y<rdim[i].z) return true; } return false; }
