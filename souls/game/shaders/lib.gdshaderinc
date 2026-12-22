global uniform vec3 hero_pos; global uniform vec4 wind; global uniform float snow; global uniform float wetness;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return vn(p)*.5+vn(p*2.03+3.1)*.25+vn(p*4.1+7.7)*.15+vn(p*8.3+1.3)*.1;}
float snowat(float y,float n){ return snow*smoothstep(44.0,60.0,y+(n-.5)*14.0); }
