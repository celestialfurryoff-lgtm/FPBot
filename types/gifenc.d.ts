declare module "gifenc" {
  export interface GifEncoderInstance {
    writeFrame(
      index: Uint8Array,
      width: number,
      height: number,
      options?: {
        palette?: number[][];
        delay?: number;
        repeat?: number;
        transparent?: boolean;
        transparentIndex?: number;
        dispose?: number;
      },
    ): void;
    finish(): void;
    bytes(): Uint8Array;
    reset(): void;
  }

  interface GifencModule {
    GIFEncoder(options?: { auto?: boolean; initialCapacity?: number }): GifEncoderInstance;
    quantize(rgba: Uint8Array, maxColors: number, options?: { format?: string; oneBitAlpha?: boolean }): number[][];
    applyPalette(rgba: Uint8Array, palette: number[][], format?: string): Uint8Array;
  }

  const gifenc: GifencModule;
  export default gifenc;
}
