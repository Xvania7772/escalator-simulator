shader_type spatial;
render_mode blend_mix,depth_draw_never;
void fragment(){ vec2 p=UV*2.0-1.0; float d=length(p*vec2(1.0+.25*p.y,1.0)); ALBEDO=vec3(.16,.20,.30); ALPHA=smoothstep(1.0,.6,d)*.55; ROUGHNESS=.9; }
