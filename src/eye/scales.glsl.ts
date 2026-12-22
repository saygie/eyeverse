/** Staggered, keeled scales. The long axis follows the curve of the socket. */
export const scales = /* glsl */ `
vec3 viperScales(vec2 p, float margin, vec3 normal, vec3 view) {
  vec3 grain = noise3(vec3(p * 4.7, 0.47)).rgb;
  vec3 fleck = noise3(vec3(p * 19.0, 0.8)).rgb;
  vec2 socket = vec2(p.x * 0.62, (p.y - 0.08*p.x) * 1.28);
  float angle = atan(socket.y, socket.x);
  vec2 uv = vec2(angle * (34.0 / TAU), (length(socket)-1.0)*5.9);
  uv.x += 0.28*uv.y;
  uv += (grain.rg-0.5)*0.18;
  float first = 8.0, second = 8.0;
  vec2 local = vec2(0.0), seed = vec2(0.0);
  for (int y=-1; y<=1; y++) {
    float row = floor(uv.y)+float(y);
    float shift = mod(row,2.0)*0.5;
    for (int x=-1; x<=1; x++) {
      vec2 cell = vec2(floor(uv.x-shift)+float(x),row);
      vec2 id = hash22(vec2(mod(cell.x,34.0),row));
      vec2 d = uv-cell-vec2(0.5+shift,0.5)-(id-0.5)*0.35;
      float dist = dot(d,d);
      if (dist<first) { second=first; first=dist; local=d; seed=id; }
      else second=min(dist,second);
    }
  }
  float seam = sqrt(second)-sqrt(first);
  float plate = smoothstep(0.012,0.134,seam);
  float keel = exp(-abs(local.y+0.13*local.x)*10.0);
  float height = (0.55 + 0.28*keel - 0.48*first - 0.22*local.y)*smoothstep(0.0,0.26,seam);
  height += 0.058*grain.b + 0.022*fleck.r;
  vec2 grad = vec2(dFdx(height),dFdy(height))/max(fwidth(p),vec2(0.0001));
  vec3 n = normalize(normal*vec3(0.52,0.52,1.0)-vec3(grad*0.072,0.0));
  vec3 key = normalize(vec3(-0.44,0.81,0.58));
  float light = max(dot(n,key),0.0);
  float shine = pow(max(dot(n,normalize(key+view)),0.0),30.0);
  float markings = smoothstep(0.48,0.76,seed.x*0.52 + grain.r*0.38 + fleck.g*0.20);
  vec3 pigment = mix(vec3(0.018,0.029,0.026),vec3(0.19,0.145,0.038),markings);
  pigment += vec3(0.29,0.18,0.04)*keel*seed.y*seed.y;
  pigment *= 0.58+0.62*grain.g+0.38*fleck.b;
  vec3 lit = pigment*(0.17+1.18*light) + vec3(0.51,0.46,0.31)*shine*(0.42+fleck.g);
  lit += vec3(0.07,0.12,0.14)*max(0.0,-n.x)*0.42;
  vec3 skin = mix(vec3(0.002,0.002,0.001),lit,plate);
  float rim = smoothstep(0.0,0.10,margin);
  vec3 lip = vec3(0.16,0.092,0.025)*exp(-abs(margin-0.026)*100.0);
  return mix(vec3(0.003,0.002,0.001),skin,rim) + lip;
}
`
