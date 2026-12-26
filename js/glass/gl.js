// Small helpers around WebGL 2. Nothing here knows about the app.

export function getContext(canvas, alpha) {
  return canvas.getContext('webgl2', { alpha, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

// Links a program and looks up every uniform once, so drawing is just `program.set({ uName: value })`.
export function createProgram(gl, vertex, fragment) {
  const program = gl.createProgram();
  const shaders = [compile(gl, gl.VERTEX_SHADER, vertex), compile(gl, gl.FRAGMENT_SHADER, fragment)];
  shaders.forEach((shader) => gl.attachShader(program, shader));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = shaders.map((shader) => gl.getShaderInfoLog(shader)).join('\n') || gl.getProgramInfoLog(program);
    throw new Error(`Shader failed: ${log}`);
  }
  shaders.forEach((shader) => gl.deleteShader(shader));
  const uniforms = new Map();
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i += 1) {
    const { name, type, size } = gl.getActiveUniform(program, i);
    uniforms.set(name.replace('[0]', ''), { at: gl.getUniformLocation(program, name), type, size });
  }
  const set = (values) => {
    for (const name in values) {
      const uniform = uniforms.get(name);
      if (!uniform) continue;
      const value = values[name];
      switch (uniform.type) {
        case gl.FLOAT: if (uniform.size > 1) gl.uniform1fv(uniform.at, value); else gl.uniform1f(uniform.at, value); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(uniform.at, value); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(uniform.at, value); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(uniform.at, value); break;
        default: gl.uniform1i(uniform.at, value);
      }
    }
  };
  return { use: () => gl.useProgram(program), set, attribute: (name) => gl.getAttribLocation(program, name) };
}

export function createTexture(gl, { filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE } = {}) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return texture;
}

// A picture that can be drawn into and then read from.
export function createTarget(gl) {
  const texture = createTexture(gl);
  const buffer = gl.createFramebuffer();
  const target = { texture, width: 0, height: 0 };
  target.resize = (width, height) => {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (w === target.width && h === target.height) return;
    target.width = w;
    target.height = h;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  };
  target.bind = () => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.viewport(0, 0, target.width, target.height);
  };
  return target;
}

export function bindTexture(gl, unit, texture) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
}

// One square, stretched by the vertex shader to wherever it is needed.
export function createSquare(gl) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  return () => { gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
}
