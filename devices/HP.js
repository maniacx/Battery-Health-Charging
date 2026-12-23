'use strict';
/* HP business laptops exposing "Battery Health Manager" bios setting through hp-bioscfg (mainline kernel 6.6 and above) */
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import * as Helper from '../lib/helper.js';

const {exitCode, fileExists, readFile, runCommandCtl} = Helper;

const HP_BHM_PATH = '/sys/class/firmware-attributes/hp-bioscfg/attributes/Battery Health Manager';
const HP_BHM_VALUE_PATH = `${HP_BHM_PATH}/current_value`;
const HP_BHM_POSSIBLE_VALUES_PATH = `${HP_BHM_PATH}/possible_values`;

// The wording of the options depends on the bios version:
// ful: "Minimize Battery Health Management" / "Maximize My Battery Duration"
// max: "Maximize Battery Health Management" / "Maximize My Battery Health"  (limits charging to about 80%)
// adv: "Let HP Manage My Battery Health"
export function findModes(possibleValues) {
    const values = (possibleValues ?? '').split(';').map(value => value.trim());
    const find = regex => values.find(value => regex.test(value)) ?? null;
    return {
        ful: find(/^minimize .*battery health|^maximize .*battery duration/i),
        max: find(/^maximize .*battery health/i),
        adv: find(/^let hp manage/i),
    };
}

export const HPSingleBattery = GObject.registerClass({
    Signals: {'threshold-applied': {param_types: [GObject.TYPE_STRING]}},
}, class HPSingleBattery extends GObject.Object {
    constructor(settings) {
        super();
        this.name = 'HP';
        this.type = 43;
        this.deviceNeedRootPermission = true;
        this.deviceHaveDualBattery = false;
        this.deviceHaveStartThreshold = false;
        this.deviceHaveVariableThreshold = false;
        this.deviceHaveBalancedMode = false;
        this._modes = findModes(readFile(HP_BHM_POSSIBLE_VALUES_PATH));
        this.deviceHaveAdaptiveMode = this._modes.adv !== null;
        this.deviceHaveExpressMode = false;
        this.deviceUsesModeNotValue = true;

        this._settings = settings;
        this.ctlPath = null;
    }

    isAvailable() {
        if (!fileExists(HP_BHM_VALUE_PATH) || !this._modes.ful || !this._modes.max)
            return false;

        this._settings.set_int('icon-style-type', 0);
        return true;
    }

    async setThresholdLimit(chargingMode) {
        this._chargingMode = chargingMode;
        const value = this._modes[this._chargingMode];
        if (!value) {
            this.emit('threshold-applied', 'error');
            return exitCode.ERROR;
        }

        if (this._verifyThreshold())
            return exitCode.SUCCESS;

        const [status] = await runCommandCtl(this.ctlPath, 'HP', value);
        if (status === exitCode.TIMEOUT) {
            this.emit('threshold-applied', 'timeout');
            return exitCode.ERROR;
        } else if (status !== exitCode.SUCCESS) {
            this.emit('threshold-applied', 'error');
            return exitCode.ERROR;
        }

        if (this._verifyThreshold())
            return exitCode.SUCCESS;

        if (this._delayReadTimeoutId)
            GLib.source_remove(this._delayReadTimeoutId);
        this._delayReadTimeoutId = null;

        await new Promise(resolve => {
            this._delayReadTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => {
                resolve();
                this._delayReadTimeoutId = null;
                return GLib.SOURCE_REMOVE;
            });
        });

        if (this._verifyThreshold())
            return exitCode.SUCCESS;

        this.emit('threshold-applied', 'not-updated');
        return exitCode.ERROR;
    }

    _verifyThreshold() {
        if (readFile(HP_BHM_VALUE_PATH)?.trim() === this._modes[this._chargingMode]) {
            this.mode = this._chargingMode;
            this.emit('threshold-applied', 'success');
            return true;
        }
        return false;
    }

    destroy() {
        if (this._delayReadTimeoutId)
            GLib.source_remove(this._delayReadTimeoutId);
        this._delayReadTimeoutId = null;
    }
});
