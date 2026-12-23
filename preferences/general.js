'use strict';
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';
import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import * as Helper from '../lib/helper.js';
const {exitCode, execCheck} = Helper;

export const General = GObject.registerClass({
    GTypeName: 'BHC_General',
    Template: GLib.Uri.resolve_relative(import.meta.url, '../ui/general.ui', GLib.UriFlags.NONE),
    InternalChildren: [
        'icon_style_mode_row',
        'icon_style_mode',
        'show_notifications',
        'show_preferences',
        'show_quickmenu_subtitle_row',
        'show_quickmenu_subtitle',
        'show_system_indicator',
        'indicator_position',
        'amend_power_indicator',
        'replug_mode_row',
        'replug_mode',
        'service_installer',
        'install_service',
        'install_service_button',
    ],
}, class General extends Adw.PreferencesPage {
    constructor(settings, currentDevice, dir) {
        super({});
        this._settings = settings;
        this._dir = dir;
        this._currentDevice = currentDevice;

        this._deviceHaveVariableThreshold = false;
        this._deviceNeedRootPermission = false;
        this._deviceHaveDualBattery = false;
        this._deviceUsesModeNotValue = false;

        if (currentDevice) {
            this._deviceHaveVariableThreshold = currentDevice.deviceHaveVariableThreshold;
            this._deviceNeedRootPermission = currentDevice.deviceNeedRootPermission;
            this._deviceHaveDualBattery = currentDevice.deviceHaveDualBattery;
            this._deviceUsesModeNotValue = currentDevice.deviceUsesModeNotValue;
        }

        this._iconModeSensitiveCheck();
        if (this._deviceUsesModeNotValue) {
            this._icon_style_mode_row.visible = false;
        } else {
            this._icon_style_mode_row.visible = true;
            if (this._deviceHaveVariableThreshold)
                this._icon_style_mode_row.set_subtitle(_('Select the type of icon for indicator and menu.\nIn threshold settings, if <b>Customise</b> mode is selected, icon type will switch to <b>Symbols Only</b> and this option will be disabled.'));
            else
                this._icon_style_mode_row.set_subtitle(_('Select the type of icon for indicator and menu.'));
        }

        this._setIndicatorPosistionRange();
        this._setupReplugMode();

        if (this._deviceNeedRootPermission) {
            this._service_installer.visible = true;
            this._updateInstallationLabelIcon();
        } else {
            this._service_installer.visible = false;
        }

        this._settings.bind(
            'icon-style-type',
            this._icon_style_mode,
            'selected',
            Gio.SettingsBindFlags.DEFAULT
        );

        this._settings.bind(
            'show-notifications',
            this._show_notifications,
            'active',
            Gio.SettingsBindFlags.DEFAULT
        );

        this._settings.bind(
            'show-preferences',
            this._show_preferences,
            'active',
            Gio.SettingsBindFlags.DEFAULT
        );

        this._settings.bind(
            'show-quickmenu-subtitle',
            this._show_quickmenu_subtitle,
            'active',
            Gio.SettingsBindFlags.DEFAULT
        );

        this._settings.bind(
            'show-system-indicator',
            this._show_system_indicator,
            'active',
            Gio.SettingsBindFlags.DEFAULT
        );

        this._settings.bind(
            'indicator-position',
            this._indicator_position,
            'value',
            Gio.SettingsBindFlags.DEFAULT
        );

        this._settings.bind(
            'amend-power-indicator',
            this._amend_power_indicator,
            'active',
            Gio.SettingsBindFlags.DEFAULT
        );

        if (this._deviceNeedRootPermission) {
            this._install_service.connect('clicked', () => {
                const installType = this._settings.get_string('polkit-status');
                if (installType === 'not-installed')
                    this._runInstallerScript('install');
                else if (installType === 'installed')
                    this._runInstallerScript('uninstall');
                else if (installType === 'need-update')
                    this._runInstallerScript('update');
            });

            this._settings.connect('changed::polkit-status', () => {
                this._updateInstallationLabelIcon();
            });
        }

        this._settings.connect('changed::default-threshold', () => {
            this._iconModeSensitiveCheck();
        });

        if (this._deviceHaveDualBattery) {
            this._settings.connect('changed::default-threshold2', () => {
                this._iconModeSensitiveCheck();
            });
        }

        this._settings.connect('changed::indicator-position-max', () => {
            this._setIndicatorPosistionRange();
        });
    }

    _iconModeSensitiveCheck() {
        if (!this._settings.get_boolean('default-threshold')) {
            this._icon_style_mode_row.sensitive = false;
            this._settings.set_int('icon-style-type', 0);
        } else if (!this._settings.get_boolean('default-threshold2') && this._deviceHaveDualBattery) {
            this._icon_style_mode_row.sensitive = false;
            this._settings.set_int('icon-style-type', 0);
        } else {
            this._icon_style_mode_row.sensitive = true;
        }
    }

    _setupReplugMode() {
        this._replug_mode_row.visible = !!this._currentDevice && !this._deviceHaveDualBattery;
        if (!this._replug_mode_row.visible)
            return;

        const modes = [['', _('Disabled')]];
        if (this._currentDevice.deviceHaveBalancedMode)
            modes.push(['bal', _('Balanced')]);
        modes.push(['max', _('Max Lifespan')]);
        if (this._currentDevice.deviceHaveAdaptiveMode)
            modes.push(['adv', _('Adaptive')]);
        if (this._currentDevice.deviceHaveExpressMode)
            modes.push(['exp', _('Express')]);

        this._replug_mode.model = Gtk.StringList.new(modes.map(([, label]) => label));
        const current = this._settings.get_string('replug-mode');
        this._replug_mode.selected = Math.max(0, modes.findIndex(([mode]) => mode === current));
        this._replug_mode.connect('notify::selected', () => {
            this._settings.set_string('replug-mode', modes[this._replug_mode.selected][0]);
        });
    }

    _setIndicatorPosistionRange() {
        this._indicator_position.set_range(0, this._settings.get_int('indicator-position-max'));
    }

    _updateInstallationLabelIcon() {
        const installType = this._settings.get_string('polkit-status');
        if (installType === 'installed') {
            this._install_service_button.set_label(_('Remove'));
            this._install_service_button.set_icon_name('user-trash-symbolic');
        } else if (installType === 'not-installed') {
            this._install_service_button.set_label(_('Install'));
            this._install_service_button.set_icon_name('emblem-system-symbolic');
        } else if (installType === 'need-update') {
            this._install_service_button.set_label(_('Update'));
            this._install_service_button.set_icon_name('software-update-available-symbolic');
        }
    }

    async _runInstallerScript(action) {
        const user = GLib.get_user_name();
        const scriptPath = this._dir.get_child('tool').get_child('installer.sh').get_path();

        // Packaging (gnome-extensions pack / extensions.gnome.org repackaging) does not
        // reliably preserve the executable bit on bundled scripts — restore it before use.
        await execCheck(['chmod', '+x', scriptPath]);

        const argv = [
            'pkexec',
            scriptPath,
            '--tool-user',
            user,
            action,
        ];
        const [status, output] = await execCheck(argv, false);
        log(`Battery Health Charging: stdout = ${output}`);
        log(`Battery Health Charging: status = ${status}`);

        if (status === exitCode.PRIVILEGE_REQUIRED)
            return;

        const toast = new Adw.Toast();
        toast.set_timeout(3);
        if (status === exitCode.SUCCESS) {
            if (action === 'install' || action === 'update') {
                this._settings.set_string('polkit-status', 'installed');
                toast.set_title(_('Installation Successful.'));
            } else if (action === 'uninstall') {
                this._settings.set_string('polkit-status', 'not-installed');
                toast.set_title(_('Uninstallation Successful.'));
            }
        } else {
            toast.set_title(_('Encountered an unexpected error.'));
        }
        this.root.add_toast(toast);
    }
});
