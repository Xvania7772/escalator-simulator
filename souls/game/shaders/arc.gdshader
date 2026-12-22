shader_type spatial;
render_mode unshaded,blend_premul_alpha,cull_disabled,depth_draw_never,shadows_disabled;
#include "res://shaders/lib.gdshaderinc"
// Летящая огненная дуга
void fragment(){ vec2 u=vec2(UV.x*2.0-1.0,UV.y*2.0-1.0); float c=u.y+u.x*u.x*.9-.35; float n=fbm(vec2(u.x*4.0,u.y*5.0+TIME*7.0)); float body=smoothstep(.10,.0,abs(c)-.03)*(1.0-pow(abs(u.x),4.0)); float tail=smoothstep(-.9,.05,-abs(c+.35)+.1)*step(c,.02)*smoothstep(.35,.8,n)*(1.0-u.x*u.x); float b=clamp(body+tail*.7,0.0,1.0); float hot=body*body*smoothstep(.45,.75,n+.25); ALBEDO=mix(vec3(1.0,.13,.012),vec3(1.0,.55,.14),hot)*b*2.1; ALPHA=b*.85; }
// Огонь перекрывает светлый фон, а не складывается с ним: иначе на закатном снегу он белеет
