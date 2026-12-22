shader_type spatial;
render_mode blend_mix,depth_draw_never,depth_test_disabled,shadows_disabled,unshaded;
void fragment(){ vec2 p=UV*2.0-1.0; float d=length(p*vec2(1.0+.25*p.y,1.0)); ALBEDO=vec3(.13,.13,.21); ALPHA=smoothstep(1.0,.6,d)*.9; ROUGHNESS=.9; }
