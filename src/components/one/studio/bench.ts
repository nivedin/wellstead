import type { Body, Gathered } from './kit';

const NUMBERS = [
  'ARRAY_BUFFER',
  'BLEND',
  'BYTE',
  'CLAMP_TO_EDGE',
  'COLOR_ATTACHMENT0',
  'COLOR_ATTACHMENT1',
  'COLOR_ATTACHMENT2',
  'COLOR_BUFFER_BIT',
  'COMPILE_STATUS',
  'DEPTH_ATTACHMENT',
  'DEPTH_BUFFER_BIT',
  'DEPTH_COMPONENT',
  'DEPTH_COMPONENT24',
  'DEPTH_TEST',
  'DYNAMIC_DRAW',
  'ELEMENT_ARRAY_BUFFER',
  'FLOAT',
  'FRAGMENT_SHADER',
  'FRAMEBUFFER',
  'FRAMEBUFFER_COMPLETE',
  'HALF_FLOAT',
  'LEQUAL',
  'LINEAR',
  'LINK_STATUS',
  'NEAREST',
  'ONE',
  'ONE_MINUS_SRC_ALPHA',
  'POLYGON_OFFSET_FILL',
  'R16F',
  'RED',
  'RENDERBUFFER',
  'RGBA',
  'RGBA16F',
  'RGBA8',
  'SHORT',
  'STATIC_DRAW',
  'TEXTURE0',
  'TEXTURE_2D',
  'TEXTURE_MAG_FILTER',
  'TEXTURE_MIN_FILTER',
  'TEXTURE_WRAP_S',
  'TEXTURE_WRAP_T',
  'TRIANGLES',
  'UNSIGNED_BYTE',
  'UNSIGNED_INT',
  'UNSIGNED_SHORT',
  'VERTEX_SHADER',
] as const;
/** WebGL's own numbers, asked for once each: on a phone they come from the other side of a bridge. */
const numbersOf = (gl: WebGL2RenderingContext) =>
  Object.fromEntries(NUMBERS.map((name) => [name, gl[name]])) as Record<(typeof NUMBERS)[number], number>;

export type Program = { made: WebGLProgram; shaders: WebGLShader[]; at: Record<string, WebGLUniformLocation | null> };

/** Makes what a studio draws with and on, and lets go of all of it when it's done. */
export function createBench(gl: WebGL2RenderingContext) {
  const GL = numbersOf(gl);
  /** What lets go of everything made here, one by one. */
  const letGo: (() => void)[] = [];

  /** What it asks for is only looked up once it has had time to be made, as that waits for it. */
  function program(vertex: string, fragment: string): Program {
    const made = gl.createProgram();
    const shaders = [
      [GL.VERTEX_SHADER, vertex],
      [GL.FRAGMENT_SHADER, fragment],
    ].map(([type, code]) => {
      const shader = gl.createShader(type as number)!;
      gl.shaderSource(shader, code as string);
      gl.compileShader(shader);
      gl.attachShader(made, shader);
      return shader;
    });
    gl.linkProgram(made);
    letGo.push(() => {
      shaders.forEach((shader) => gl.deleteShader(shader));
      gl.deleteProgram(made);
    });
    return { made, shaders, at: {} };
  }
  /** Looks up what each program asks for; the first call waits for them, so give them a moment. Null, or why this phone can't. */
  function ready<Name extends string>(programs: Record<Name, Program>, asks: Record<Name, string[]>): string | null {
    for (const [name, asked] of Object.entries(asks) as [Name, string[]][]) {
      const { made, shaders, at } = programs[name];
      if (!gl.getProgramParameter(made, GL.LINK_STATUS)) {
        const why = shaders
          .map((s) => (gl.getShaderParameter(s, GL.COMPILE_STATUS) ? '' : gl.getShaderInfoLog(s)))
          .join('');
        return `${name}: ${why || gl.getProgramInfoLog(made)}`;
      }
      for (const uniform of asked) at[uniform] = gl.getUniformLocation(made, uniform);
    }
    return null;
  }

  function texture(unit: number, filter: number) {
    const made = gl.createTexture();
    letGo.push(() => gl.deleteTexture(made));
    gl.activeTexture(GL.TEXTURE0 + unit);
    gl.bindTexture(GL.TEXTURE_2D, made);
    gl.texParameteri(GL.TEXTURE_2D, GL.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(GL.TEXTURE_2D, GL.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(GL.TEXTURE_2D, GL.TEXTURE_WRAP_S, GL.CLAMP_TO_EDGE);
    gl.texParameteri(GL.TEXTURE_2D, GL.TEXTURE_WRAP_T, GL.CLAMP_TO_EDGE);
    return made;
  }
  function vertexArray(set: () => void) {
    const made = gl.createVertexArray();
    letGo.push(() => gl.deleteVertexArray(made));
    gl.bindVertexArray(made);
    set();
    gl.bindVertexArray(null);
    return made;
  }
  function buffer() {
    const made = gl.createBuffer();
    letGo.push(() => gl.deleteBuffer(made));
    return made;
  }
  function framebuffer() {
    const made = gl.createFramebuffer();
    letGo.push(() => gl.deleteFramebuffer(made));
    return made;
  }
  function depthbuffer() {
    const made = gl.createRenderbuffer();
    letGo.push(() => gl.deleteRenderbuffer(made));
    return made;
  }
  /** One of a shape's attributes, from a buffer of its own. */
  function attribute(at: number, size: number, type: number, normalized: boolean, data?: ArrayBufferView) {
    const own = buffer();
    gl.bindBuffer(GL.ARRAY_BUFFER, own);
    if (data) gl.bufferData(GL.ARRAY_BUFFER, data, GL.STATIC_DRAW);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, type, normalized, 0, 0);
    return own;
  }

  /** The map every lamp's shadows are drawn on, a tile each. */
  function shades(unit: number, width: number, height: number) {
    const map = texture(unit, GL.NEAREST);
    gl.texImage2D(GL.TEXTURE_2D, 0, GL.DEPTH_COMPONENT24, width, height, 0, GL.DEPTH_COMPONENT, GL.UNSIGNED_INT, null);
    const frame = framebuffer();
    gl.bindFramebuffer(GL.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(GL.FRAMEBUFFER, GL.DEPTH_ATTACHMENT, GL.TEXTURE_2D, map, 0);
    // Drawn to once before a shader that names it will run.
    gl.clear(GL.DEPTH_BUFFER_BIT);
    return frame;
  }

  const lifter = (body: Body) =>
    vertexArray(() => {
      attribute(0, 4, GL.SHORT, true, body.position);
      attribute(1, 4, GL.BYTE, true, body.normal);
      attribute(2, 4, GL.UNSIGNED_BYTE, true, body.baked);
      attribute(3, 4, GL.UNSIGNED_BYTE, false, body.bone);
      attribute(4, 4, GL.UNSIGNED_BYTE, true, body.weight);
      gl.bindBuffer(GL.ELEMENT_ARRAY_BUFFER, buffer());
      gl.bufferData(GL.ELEMENT_ARRAY_BUFFER, body.index, GL.STATIC_DRAW);
    });
  /** The things round the lifter, and what sends them. */
  function things() {
    const parts = {} as Record<'position' | 'normal' | 'print' | 'which', WebGLBuffer>;
    const array = vertexArray(() => {
      parts.position = attribute(0, 3, GL.FLOAT, false);
      parts.normal = attribute(1, 4, GL.SHORT, true);
      parts.print = attribute(2, 2, GL.UNSIGNED_SHORT, true);
      parts.which = attribute(3, 4, GL.UNSIGNED_BYTE, false);
      gl.bindBuffer(GL.ELEMENT_ARRAY_BUFFER, buffer());
    });
    return {
      array,
      send(all: Gathered) {
        for (const name of ['position', 'normal', 'print', 'which'] as const) {
          gl.bindBuffer(GL.ARRAY_BUFFER, parts[name]);
          gl.bufferData(GL.ARRAY_BUFFER, all[name], GL.DYNAMIC_DRAW);
        }
        gl.bindVertexArray(array);
        gl.bufferData(GL.ELEMENT_ARRAY_BUFFER, all.index, GL.DYNAMIC_DRAW);
        gl.bindVertexArray(null);
      },
    };
  }

  return {
    GL,
    program,
    ready,
    texture,
    framebuffer,
    depthbuffer,
    vertexArray,
    attribute,
    shades,
    lifter,
    things,
    /** One shape that covers the picture. */
    sheet: () => vertexArray(() => attribute(0, 2, GL.FLOAT, false, new Float32Array([-1, -1, 3, -1, -1, 3]))),
    dispose() {
      for (const free of letGo.splice(0)) free();
    },
  };
}
