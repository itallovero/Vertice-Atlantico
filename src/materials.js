import * as T from 'three';

export const sunDirection = new T.Vector3(-0.59, 0.115, -0.80).normalize();

export function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function canvasTexture(w, h, paint, color = true) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d'), w, h);
  const texture = new T.CanvasTexture(canvas);
  if (color) texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

export function groundTexture(asphalt, bump = false) {
  const random = seeded(asphalt ? 24 : 43);
  const tex = canvasTexture(256, 256, (ctx, width, height) => {
    const image = ctx.createImageData(width, height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const noise = (random() - 0.5) * 36;
        const strata = Math.sin(x * 0.073 + Math.sin(y * 0.16)) * (asphalt ? 4 : 9);
        const value = 113 + noise + strata + (random() > 0.96 ? 34 : 0);
        image.data[i] = value;
        image.data[i + 1] = bump ? value : value * (asphalt ? 0.985 : 0.87);
        image.data[i + 2] = bump ? value : value * (asphalt ? 0.975 : 0.69);
        image.data[i + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  }, !bump);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

const skyColor = /* glsl */ `
  vec3 skyTint(vec3 dir) {
    float h = max(dir.y, 0.);
    float facing = max(0., dot(normalize(vec3(dir.x, 0., dir.z)), normalize(vec3(solar.x,0.,solar.z))));
    vec3 horizon = mix(vec3(.27,.37,.43), vec3(1.,.52,.27), pow(facing, 6.) * exp(-h * 2.));
    vec3 sky = mix(horizon, vec3(.055,.124,.22), pow(h, .33));
    float glow = pow(max(dot(dir, solar), 0.), 30.);
    return sky + glow * vec3(.52,.25,.09);
  }

  float hash(vec2 p) {
    return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }

  float fbm(vec2 q) {
    return noise(q)*.54+noise(q*2.03)*.27+noise(q*4.11)*.13+noise(q*8.08)*.06;
  }
`;

export function makeSky() {
  const uniforms = { solar: { value: sunDirection }, detail: { value: 1 } };
  const sky = new T.Mesh(new T.SphereGeometry(2000, 32, 16), new T.ShaderMaterial({
    uniforms, side: T.BackSide, depthWrite: false,
    vertexShader: `
      varying vec3 dir;
      void main() {
        dir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 dir;
      uniform vec3 solar;
      uniform float detail;
      ${skyColor}
      void main() {
        vec3 d = normalize(dir);
        vec3 col = skyTint(d);
        vec2 p = d.xz / (.17 + max(d.y,0.)) * vec2(7.3,11.3);
        float clouds = detail > .5 ? fbm(p + vec2(noise(p*.37), noise(p*.51))*2.) : noise(p*.68);
        float streak = smoothstep(.50,.69,clouds)*smoothstep(.016,.12,d.y);
        float facing = pow(max(dot(d,solar),0.),9.);
        vec3 cloudTint = mix(vec3(.085,.12,.19), vec3(.57,.24,.14), facing);
        col = mix(col, cloudTint, streak * .68);
        float sun = smoothstep(.99974,.99987,dot(d,solar));
        col += vec3(3.3,1.63,.59)*sun;
        gl_FragColor = vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sky.frustumCulled = false;
  return sky;
}

export function makeWater() {
  const uniforms = { solar: { value: sunDirection }, seconds: { value: 0 }, detail: { value: 1 } };
  const water = new T.Mesh(new T.PlaneGeometry(3550, 3550), new T.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 world;
      void main() {
        world = (modelMatrix * vec4(position,1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
      }`,
    fragmentShader: `
      varying vec3 world;
      uniform vec3 solar;
      uniform float detail;
      uniform float seconds;
      ${skyColor}
      void main() {
        vec3 toEye = cameraPosition - world;
        vec3 eye = normalize(toEye);
        vec2 p = world.xz;
        float t = seconds;
        float waves = sin(p.x*.11+p.y*.35-t*1.7) + sin(p.x*.29-p.y*.16+t*1.3) + sin(p.y*.83+p.x*.41-t*2.2)*.24;
        vec3 normal = normalize(vec3(waves*.042,1.,sin(p.y*.36+p.x*.18+t*1.7)*.095));
        vec3 ref = reflect(-eye, normal);
        float fresnel = pow(1.-max(eye.y,0.),4.);
        vec3 tint = vec3(.018,.105,.145);
        vec3 col = mix(tint, skyTint(ref)*vec3(.51,.61,.68), .18+fresnel*.69);
        float flare = pow(max(dot(ref,solar),0.),57.);
        float grain = detail > .5 ? noise(p*.7 + t*.34) : .64;
        col += vec3(.89,.40,.115)*flare*(.28+grain*.72);
        float swell = sin(p.x*.09 + p.y*.18 + cos(p.x*.093)*1.8-t*1.25) + sin(p.y*.66-p.x*.19+t*.7)*.36;
        col += vec3(.13,.29,.31)*pow(max(swell-.72,0.),2.4)*exp(-length(toEye)*.002);
        col = mix(col, skyTint(vec3(-eye.x,0.,-eye.z))*.62, smoothstep(390.,1720.,length(toEye)));
        gl_FragColor = vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = -9;
  return water;
}

export function environmentMap() {
  const texture = canvasTexture(256, 128, (ctx, w, h) => {
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, '#4b6482');
    gradient.addColorStop(0.29, '#9eaaa9');
    gradient.addColorStop(0.48, '#efb789');
    gradient.addColorStop(0.5, '#958d89');
    gradient.addColorStop(0.62, '#354f51');
    gradient.addColorStop(1, '#171b26');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    const sun = ctx.createRadialGradient(159, 57, 2, 159, 57, 36);
    sun.addColorStop(0, '#fff5d0');
    sun.addColorStop(0.19, '#ffe3b0');
    sun.addColorStop(1, '#e7a65b00');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
  });
  texture.mapping = T.EquirectangularReflectionMapping;
  return texture;
}
