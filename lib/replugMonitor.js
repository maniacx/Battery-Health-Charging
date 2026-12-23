'use strict';
import {nextReplugState} from './replugState.js';

// When Full Capacity mode is used temporarily (e.g. before a trip), switch back to the mode chosen in
// 'replug-mode' once the charger is disconnected and connected again.
// Runs in [user] and [unlock-dialog] session mode, so that changes while the screen is locked are not missed.
export class ReplugMonitor {
    constructor(settings, linePowerDevices, applyMode) {
        this._settings = settings;
        this._linePowerDevices = linePowerDevices;
        this._applyMode = applyMode;

        this._settings.connectObject(
            'changed::charging-mode', () => this._update(),
            'changed::replug-mode', () => this._update(),
            this
        );
        this._linePowerDevices.forEach(device => {
            device.connectObject('notify::online', () => this._update(), this);
        });
        this._update();
    }

    _update() {
        const replugMode = this._settings.get_string('replug-mode');
        const online = this._linePowerDevices.some(device => device.online);
        const {state, restore} = replugMode === ''
            ? {state: 'idle', restore: false}
            : nextReplugState(this._settings.get_string('replug-state'), this._settings.get_string('charging-mode'), online);

        if (state !== this._settings.get_string('replug-state'))
            this._settings.set_string('replug-state', state);
        if (restore)
            this._applyMode(replugMode);
    }

    destroy() {
        this._linePowerDevices.forEach(device => device.disconnectObject(this));
        this._settings.disconnectObject(this);
        this._settings = null;
    }
}
