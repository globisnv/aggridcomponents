import { Injectable, Signal, signal } from '@angular/core';
import type { ServoyPublicService } from '@servoy/public';

/**
 * The i18n messages of the Globis column filters, shared by all filters of the client: every filter of a grid
 * asked the server for the same keys when it was created. Each key is asked once; Servoy sends the messages again
 * in the new language when the locale changes.
 *
 * ServoyPublicService is provided below the root injector, so the filters pass theirs.
 */
@Injectable({ providedIn: 'root' })
export class GlobisFilterTranslations {
    // a new object on every update, signals compare by ===
    private readonly messages = signal<Readonly<Record<string, string>>>({});
    private readonly requestedKeys = new Set<string>();

    /** The messages received so far, keyed by i18n key; asks the server for the keys not asked yet. */
    get(servoy: ServoyPublicService, keys: string[]): Signal<Readonly<Record<string, string>>> {
        const newKeys = keys.filter((key) => !this.requestedKeys.has(key));
        if (newKeys.length) {
            newKeys.forEach((key) => this.requestedKeys.add(key));
            servoy.listenForI18NMessages(...newKeys).messages((messages) => {
                this.messages.update((current) => ({ ...current, ...Object.fromEntries(messages) }));
            });
        }
        return this.messages.asReadonly();
    }
}
