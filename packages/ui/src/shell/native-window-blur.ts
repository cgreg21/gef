type BlurParameters = [number, number, number];

type BlurCompositor = {
    get_background_blur_params(): BlurParameters;
    set_background_blur_params(radius: number, saturation: number, noise: number): void;
};

type BlurSettings = {
    get_boolean(key: string): boolean;
    get_int(key: string): number;
};

function supportsNativeBlur(compositor: object): compositor is BlurCompositor {
    return 'get_background_blur_params' in compositor &&
        typeof compositor.get_background_blur_params === 'function' &&
        'set_background_blur_params' in compositor &&
        typeof compositor.set_background_blur_params === 'function';
}

export class NativeWindowBlur {
    private originalRadius: number | null = null;
    private appliedRadius: number | null = null;
    private warned = false;

    constructor(private compositor: object, private settings: BlurSettings) {
        this.sync();
    }

    sync() {
        if (!this.settings.get_boolean('window-native-blur-customize')) {
            this.restore();
            return;
        }
        if (!supportsNativeBlur(this.compositor)) {
            if (!this.warned) {
                console.warn('G-OS : le réglage du flou natif des fenêtres est indisponible sur ce compositeur');
                this.warned = true;
            }
            return;
        }
        const [radius, saturation, noise] = this.compositor.get_background_blur_params();
        this.originalRadius ??= radius;
        const desired = this.settings.get_int('window-native-blur-radius');
        if (radius !== desired)
            this.compositor.set_background_blur_params(desired, saturation, noise);
        this.appliedRadius = desired;
    }

    private restore() {
        if (this.originalRadius !== null && this.appliedRadius !== null &&
            supportsNativeBlur(this.compositor)) {
            const [radius, saturation, noise] = this.compositor.get_background_blur_params();
            if (radius === this.appliedRadius && radius !== this.originalRadius)
                this.compositor.set_background_blur_params(this.originalRadius, saturation, noise);
        }
        this.originalRadius = null;
        this.appliedRadius = null;
    }

    destroy() {
        this.restore();
    }
}
