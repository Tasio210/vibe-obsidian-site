(() => {
'use strict';

// Model space: X runs along the stick, Z points out of the lid.
function shape() {
  const mesh = [];
  const triangle = (...points) => points.forEach(p => mesh.push(...p));
  const quad = (a,b,c,d) => { triangle(a,b,c); triangle(a,c,d); };

  // Join rounded rectangles. Each profile row specifies height, inset,
  // normal elevation and the material of the band leading to the next row.
  function shell(cx, width, depth, radius, profile, cap) {
    const rings = profile.map(([z,inset,angle,material]) => {
      const ring = [];
      for (let side = 0; side < 4; side++) {
        const x = cx + (side === 0 || side === 3 ? 1 : -1) * (width/2-radius);
        const y = (side < 2 ? 1 : -1) * (depth/2-radius);
        for (let step=0; step<=16; step++) {
          const a = (side+step/16)*Math.PI/2;
          const c = Math.cos(a), s = Math.sin(a);
          ring.push([x+(radius-inset)*c, y+(radius-inset)*s, z,
            c*Math.cos(angle), s*Math.cos(angle), Math.sin(angle), material]);
        }
      }
      return ring;
    });
    const withMat = (v,m) => [...v.slice(0,6),m];
    rings.forEach((row,i) => {
      const next = rings[i+1];
      row.forEach((a,j) => {
        const k=(j+1)%row.length;
        if (next) quad(a,row[k],withMat(next[k],a[6]),withMat(next[j],a[6]));
        if (i===0 || !next) {
          const normal = i===0 ? -1 : 1;
          const flat = p => [p[0],p[1],a[2],0,0,normal,cap];
          triangle(flat([cx,0]),flat(a),flat(row[k]));
        }
      });
    });
  }

  // Machined graphite, polished chamfers and recessed light guide.
  shell(.45,4.62,2.06,.39,[
    [-.335,.115,-1.57,0],[-.328,.068,-1.20,1],[-.302,.023,-.63,1],
    [-.26,0,0,0],[-.055,0,0,1],[-.034,.006,.72,2],[-.029,.008,0,3],
    [.017,.008,0,2],[.023,.006,-.72,1],[.041,0,0,0],[.248,0,0,1],
    [.285,.01,.46,1],[.32,.048,1.12,1],[.335,.097,1.57,0]
  ],4);
  shell(-1.91,.37,1.37,.11,[
    [-.27,.058,-1.57,2],[-.225,0,0,2],[.225,0,0,1],[.27,.058,1.57,2]
  ],2);

  // Hollow HDMI connector, asymmetric cut corners, insulating tongue and pins.
  function tube(profile, front, back, mat) {
    profile.forEach(([y,z],i) => {
      const [u,v] = profile[(i+1)%profile.length];
      const len = Math.hypot(u-y,v-z);
      const point = (x,a,b) => [x,a,b,0,(v-z)/len,(y-u)/len,mat];
      quad(point(front,y,z),point(back,y,z),point(back,u,v),point(front,u,v));
    });
  }
  const outer = [[-.54,-.205],[.54,-.205],[.54,.065],[.40,.205],[-.40,.205],[-.54,.065]];
  const inner = outer.map(([y,z]) => [y*.93,z*.85]);
  tube(outer,-2.91,-2,5);
  tube(inner,-2.91,-2,2);
  outer.forEach((p,i) => {
    const j = (i+1)%outer.length;
    const rim = q => [-2.91,...q,-1,0,0,6];
    quad(rim(p),rim(outer[j]),rim(inner[j]),rim(inner[i]));
  });
  const face = (x,y,z,w,h,m) => {
    const v=(a,b)=>[x,a,b,-1,0,0,m];
    quad(v(y,z),v(y+w,z),v(y+w,z+h),v(y,z+h));
  };
  face(-2.10,-.5,-.17,1,.34,2);
  face(-2.82,-.44,-.058,.88,.116,2);
  tube([[-.44,-.058],[.44,-.058],[.44,.058],[-.44,.058]],-2.82,-2.10,2);
  for (let i=0;i<19;i++) face(-2.825,-.413+.044*i,i%2 ? -.053 : .014,.022,.04,6);
  return new Float32Array(mesh);
}

function branding() {
  const image = document.createElement('canvas');
  image.width = 1024;
  image.height = 512;
  const pen = image.getContext('2d');
  pen.textAlign = 'center';
  pen.fillStyle = '#fff';
  pen.font = '1000 168px Arial, sans-serif';
  pen.letterSpacing = '-9px';
  pen.fillText('VIBE',510,152);
  pen.font = 'bold 29px Arial, sans-serif';
  pen.letterSpacing = '16px';
  pen.fillText('OBSIDIAN',520,212);
  pen.strokeStyle = '#fff';
  pen.lineWidth = 24;
  pen.lineCap = 'round';
  [27,64,90,48,20].forEach((size,i) => {
    pen.beginPath();
    pen.moveTo(420+i*46,383-size);
    pen.lineTo(420+i*46,383+size);
    pen.stroke();
  });
  return image;
}

const vertex = `
  attribute vec3 position;
  attribute vec3 normal;
  attribute float material;
  uniform mat3 rotation;
  varying vec3 localPos, world, surface;
  varying float kind;

  void main() {
    localPos = position;
    world = rotation * position;
    surface = rotation * normal;
    kind = material;
    float w = 1.0 - world.z/13.0;
    gl_Position = vec4((world.xy + vec2(.15,.06)) / vec2(3.12,2.34), -world.z*.25, w);
  }
`;

const fragment = `
  precision highp float;
  varying vec3 localPos, world, surface;
  varying float kind;
  uniform sampler2D decal;
  uniform vec3 light;

  float grain(vec2 p) {
    vec3 h = fract(vec3(p.xyx)*.1031);
    h += dot(h,h.yzx+33.33);
    return fract((h.x+h.y)*h.z) - .5;
  }
  float spot(vec3 r,vec3 direction,float power) {
    return pow(max(0.,dot(r,normalize(direction))),power);
  }
  float capsule(vec2 p,vec2 span,float radius) {
    return length(max(abs(p)-span,0.))-radius;
  }
  float inside(float d) {return 1.-smoothstep(-.006,.006,d);}

  void main() {
    vec3 n = normalize(surface);
    vec3 v = normalize(vec3(0.,0.,13.)-world);
    vec3 r = reflect(-v,n);
    vec3 p = localPos;
    p.x -= .45;
    vec2 uv = p.xy;
    float rim = pow(1.-abs(dot(v,n)),3.);
    float dust = grain(gl_FragCoord.xy);
    // Area light reflections in a dark studio.
    vec3 silver = vec3(.84,.86,1.);
    float panel = spot(r,vec3(-.72,.6,.35),5.) + .42*spot(r,vec3(.3,1.,-.6),14.);
    float strip = pow(max(0.,1.-abs(r.y-.53*r.x-.24)),12.);
    float edge = spot(r,vec3(1.,-.35,-.3),7.) + .62*spot(r,vec3(-.6,-1.,-.2),6.);
    float base = clamp(.42+.45*n.y-.32*n.x,0.,1.);
    float led = exp(-12.*abs(p.z+.007));
    float sweep = exp(-pow(abs(uv.x+.58*uv.y+1.4),2.)*.65);
    vec3 col = vec3(.025,.025,.048)+silver*(base*.12+panel*.23+rim*.28);
    col += light*(edge*.42+led*.65+.16*rim);
    if (kind < .5) {
      // Slots, a tiny illuminated status bar and the case seam.
      vec2 slots = vec2(mod(p.x+.06,.12)-.06,p.z+.153);
      if (abs(p.y)>1.02 && p.x>.54 && p.x<1.86) {
        float d = capsule(slots,vec2(.008,.04),.026);
        col += silver*.16*inside(d-.011);
        col = mix(col,vec3(.007,.005,.016),inside(d));
      }
      float status = capsule(vec2(p.x+1.54,p.z+.16),vec2(.092,0.),.021);
      if (abs(p.y)>1.02) col += light*exp(-14.*abs(status)) + vec3(.9)*inside(status);
    } else if (kind < 1.5) {
      col = vec3(.09,.08,.14)+silver*(.07+.65*panel+.46*rim+.64*strip+.18*sweep) +
        light*(.25+edge*.85+led*.37);
    } else if (kind < 2.5) {
      col = vec3(.018,.014,.026)+silver*(.08*base+.18*panel+.13*rim);
    } else if (kind < 3.5) {
      col = light*1.65+vec3(.43+.25*sweep);
    } else if (kind < 4.5) {
      // Micro-textured lid. The two sides have separate inlaid marks.
      col = vec3(.048,.048,.077)+silver*(.045*base+.11*panel+.12*rim);
      col += silver*(.075+.22*base)*sweep*(.84+.16*uv.y);
      col += light*(.13*edge+.095*max(0.,uv.x-.8)+.10*rim);
      col += dust*.043;
      bool top = p.z>0.;
      // Each half of the 1024 x 512 atlas is a 4:1 decal.
      vec2 st = vec2(uv.x/4.55+.5,(top ? -uv.y : uv.y)/1.14+.5);
      float ink = texture2D(decal,vec2(st.x,clamp(st.y,.02,.98)*.5+(top ? 0. : .5))).a;
      vec3 enamel = vec3(.86)+light*.16+silver*(.09*panel+.08*strip);
      if (!top) {
        vec2 hole = mod(uv+.05,.10)-.05;
        float slot = length(hole)-.028;
        float area = capsule(abs(uv)-vec2(1.37,0.),vec2(.36,.5),.09);
        col *= 1.-.84*inside(slot)*inside(area);
        float screw = length(abs(uv)-vec2(1.97,.70));
        col = mix(col,vec3(.025)+silver*.08*inside(screw-.045),inside(screw-.07));
        enamel = light*1.15+.21;
      }
      col = mix(col,enamel,ink);
    } else {
      float sheen = .61+.24*sin(6.5*p.y+1.6*p.x+4.*n.y)+.06*sin(p.y*18.+1.8*p.x)+panel*.38;
      col = vec3(1.,.88,.72)*(sheen+rim*.3)+dust*.055;
      if (kind < 5.5) {
        col *= .5+.5*smoothstep(-2.58,-2.16,-p.x);
        float latch = capsule(vec2(p.x+3.06,abs(p.y)-.24),vec2(.048,.033),.009);
        if (abs(p.z)>.2) col *= 1.-.81*inside(latch);
      }
    }
    gl_FragColor = vec4(col+dust*.009,1.);
  }
`;

function renderer(gl) {
  const program = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER,vertex);
  attach(gl.FRAGMENT_SHADER,fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const model = shape();
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,model,gl.STATIC_DRAW);
  function attribute(name, size, offset) {
    const index = gl.getAttribLocation(program,name);
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index,size,gl.FLOAT,false,28,offset);
  }
  attribute('position',3,0);
  attribute('normal',3,12);
  attribute('material',1,24);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,branding());
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.enable(gl.DEPTH_TEST);
  const orientation = gl.getUniformLocation(program,'rotation');
  const light = gl.getUniformLocation(program,'light');
  return (angle,color) => {
    const {cos,sin} = Math;
    // Roll about the long axis, then point the HDMI end towards the viewer.
    const x=cos(angle), a=sin(angle);
    const y=cos(.34), b=sin(.34);
    const z=cos(.47), c=sin(.47);
    gl.uniformMatrix3fv(orientation,false,[
      z*y, c*y, -b,
      z*b*a-c*x, c*b*a+z*x, y*a,
      z*b*x+c*a, c*b*x-z*a, y*x
    ]);
    gl.uniform3fv(light,color);
    gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES,0,model.length/7);
  };
}

function viewer() {
  const stage = document.querySelector('.stage');
  const canvas = stage.querySelector('canvas');
  const play = stage.querySelector('.play');
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const gl = canvas.getContext('webgl',{alpha:true,antialias:true});
  if (!gl) return;

  let render;
  let visible = true;
  let running = !preference.matches;
  let drag = null;
  let frame = 0;
  let lastTime = 0;
  let angle = -.61;
  let color = [.56,.23,1.];

  function paint() {
    if (!render) return;
    render(angle,color);
    const degrees = (Math.round(angle*180/Math.PI)%360+360)%360;
    if (canvas.getAttribute('aria-valuenow') !== String(degrees)) {
      canvas.setAttribute('aria-valuenow',degrees);
      canvas.setAttribute('aria-valuetext',degrees+'°');
    }
  }

  function tick(time) {
    const dt = lastTime ? Math.min((time-lastTime)/1000,.075) : 0;
    lastTime = time;
    // Linger on the lid, pass the narrow edges more quickly.
    angle += dt*(.18+.36*(1-Math.cos(angle)));
    paint();
    frame = requestAnimationFrame(tick);
  }

  function sync() {
    cancelAnimationFrame(frame);
    lastTime = 0;
    play.setAttribute('aria-label',running ? 'Zatrzymaj obrót' : 'Wznów obrót');
    play.classList.toggle('paused',!running);
    if (render && visible && !document.hidden && running && !drag) frame = requestAnimationFrame(tick);
  }

  function resize() {
    const width = Math.min(1400,Math.round(canvas.clientWidth*Math.min(Math.max(devicePixelRatio,1.5),2)));
    if (width && canvas.width !== width) {
      canvas.width = width;
      canvas.height = Math.round(width*.75);
    }
    paint();
  }

  function init() {
    try {
      render = renderer(gl);
      resize();
      stage.classList.add('ready');
      sync();
    } catch (error) {
      console.warn('Podgląd 3D niedostępny',error);
    }
  }

  play.addEventListener('click',() => {
    running = !running;
    sync();
  });
  const swatches = stage.querySelectorAll('[data-rgb]');
  for (const swatch of swatches) {
    swatch.addEventListener('click',() => {
      for (const button of swatches) button.setAttribute('aria-pressed',button===swatch);
      const rgb = swatch.dataset.rgb;
      stage.style.setProperty('--beam',rgb);
      color = rgb.split(' ').map(value=>Number(value)/255);
      paint();
    });
  }
  canvas.addEventListener('pointerdown',event => {
    if (!event.isPrimary || event.button!==0) return;
    canvas.setPointerCapture(event.pointerId);
    drag = {x:event.clientX,angle,id:event.pointerId};
    sync();
  });
  canvas.addEventListener('pointermove',event => {
    if (event.pointerId!==drag?.id) return;
    angle = drag.angle+(event.clientX-drag.x)*Math.PI*2/canvas.clientWidth;
    paint();
  });
  canvas.addEventListener('lostpointercapture',event => {
    if (event.pointerId!==drag?.id) return;
    drag = null;
    sync();
  });
  canvas.addEventListener('keydown',event => {
    const step = Math.PI/12;
    const steps = {ArrowRight:step,ArrowUp:step,ArrowLeft:-step,ArrowDown:-step,Home:-angle,End:359*Math.PI/180-angle};
    if (event.key===' ' || event.key==='Enter') play.click();
    else if (Object.hasOwn(steps,event.key)) {
      running = false;
      angle += steps[event.key];
      paint();
      sync();
    } else return;
    event.preventDefault();
  });
  preference.addEventListener('change',() => {
    running = !preference.matches;
    sync();
  });
  document.addEventListener('visibilitychange',sync);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(canvas);
  new ResizeObserver(resize).observe(stage);
  canvas.addEventListener('webglcontextlost',event => {
    event.preventDefault();
    render = null;
    stage.classList.remove('ready');
    sync();
  });
  canvas.addEventListener('webglcontextrestored',init);
  init();
}

viewer();
})();
