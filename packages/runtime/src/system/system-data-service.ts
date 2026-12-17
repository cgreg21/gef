import { errorMessage } from '../../../shared/src/errors/error-message.js';
import { cpuUsage, type SystemStats } from '../../../shared/src/format/system-utilities.js';

/** The GLib timers the service uses (the Shell passes its `GLib`). */
export interface SystemTimers {
    readonly PRIORITY_DEFAULT: number;
    readonly SOURCE_CONTINUE: boolean;
    timeout_add_seconds(priority: number, interval: number, callback: () => boolean): number;
    source_remove(id: number): boolean;
}

export interface SystemSnapshot extends SystemStats {
    temperatures: {name: string; value: number}[];
    sensorError: string;
}

export interface SystemRequest {
    promise: Promise<SystemSnapshot>;
    cancel(): void;
}

export class SystemDataService {
    system: SystemSnapshot | null = null;
    cpu: number | null = null;
    systemError = '';
    private listeners = new Set<() => void>();
    private timer = 0;
    private request: SystemRequest | null = null;
    private generation = 0;
    private disposed = false;

    constructor(private readonly environment: {
        GLib: SystemTimers;
        readSystem(): SystemRequest;
    }) {}

    subscribe(callback: () => void): () => void {
        if (this.disposed)
            return () => {};
        this.listeners.add(callback);
        callback();
        if (!this.timer && this.listeners.size) {
            this.refresh();
            const {GLib} = this.environment;
            this.timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 5, () => {
                this.refresh();
                return GLib.SOURCE_CONTINUE;
            });
        }
        let active = true;
        return () => {
            if (!active)
                return;
            active = false;
            this.listeners.delete(callback);
            if (!this.listeners.size) {
                this.stop();
                this.system = null;
                this.cpu = null;
                this.systemError = '';
            }
        };
    }

    refresh(): void {
        if (this.disposed || this.request || !this.listeners.size)
            return;
        const generation = this.generation;
        let request: SystemRequest;
        try {
            request = this.environment.readSystem();
        } catch (error) {
            this.systemError = errorMessage(error);
            for (const listener of this.listeners)
                listener();
            return;
        }
        this.request = request;
        void request.promise.then(stats => {
            if (this.disposed || generation !== this.generation)
                return;
            this.cpu = cpuUsage(this.system, stats);
            this.system = stats;
            this.systemError = '';
        }).catch(error => {
            if (!this.disposed && generation === this.generation) {
                this.systemError = errorMessage(error);
                console.warn('G-OS system indicator:', error);
            }
        }).finally(() => {
            if (this.request === request) {
                this.request = null;
                for (const listener of this.listeners)
                    listener();
            }
        });
    }

    private stop(): void {
        this.generation++;
        if (this.timer)
            this.environment.GLib.source_remove(this.timer);
        this.timer = 0;
        this.request?.cancel();
        this.request = null;
    }

    destroy(): void {
        this.disposed = true;
        this.stop();
        this.listeners.clear();
        this.system = null;
        this.cpu = null;
    }
}
