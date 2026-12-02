import { tooltipState } from '#lib/stores/tooltipState.svelte.ts';
import { gameSettingsState } from '#lib/stores/gameSettingsState.svelte.ts';
import { logService } from "#lib/services/logService.svelte.ts";

/**
 * @typedef {Object} HotkeyData
 * @property {string} text
 * @property {boolean} singleChar
 */

/**
 * @typedef {Object} TooltipData
 * @property {string=} title
 * @property {HotkeyData[]} hotkeys
 */

/**
 * @param {string[] | undefined} keys
 * @param {string=} title
 * @returns {TooltipData}
 */
function formatHotkeys(keys, title) {
  const hotkeys = (Array.isArray(keys) ? keys : []).filter(key => key).map(key => {
    let keyText = key;
    if (key.startsWith('Key')) {
      if (key === 'KeyI') {
        keyText = 'i';
      } else {
        keyText = key.substring(3);
      }
    } else if (key.startsWith('Numpad')) {
      keyText = `NumPad ${key.substring(6)}`;
    } else if (key.startsWith('Digit')) {
      keyText = key.substring(5);
    }
    return {
      text: keyText,
      singleChar: keyText.length === 1
    };
  });
  
  return { title, hotkeys };
}

/**
 * @typedef {string | {key: string, title?: string} | {action: import('#lib/stores/gameSettingsTypes.ts').KeybindingAction, title?: string}} HotkeyTooltipParam
 */

/**
 * A Svelte action to show a tooltip with assigned hotkeys.
 * Can take a game action name to look up in settings, or a static key.
 * @param {HTMLElement} node The element to attach the tooltip to.
 * @param {HotkeyTooltipParam} param
 */
export function hotkeyTooltip(node, param) {
  /** @type {TooltipData | string | null} */
  let tooltipContent = null;
  const originalTitle = node.title;
  node.title = '';

  logService.tooltip('hotkeyTooltip action created for node:', node);

  /** @param {HotkeyTooltipParam} newParam */
  function updateTooltipContent(newParam) {
    const settings = gameSettingsState.state;
    let keys, title;

    if (typeof newParam === 'string') {
      keys = settings.keybindings[/** @type {import('#lib/stores/gameSettingsTypes.ts').KeybindingAction} */ (newParam)];
      title = undefined;
    } else if (newParam && typeof newParam === 'object') {
      if ('key' in newParam && newParam.key) {
        keys = [newParam.key];
      } else if ('action' in newParam && newParam.action) {
        keys = settings.keybindings[newParam.action];
      }
      title = newParam.title;
    }
    
    tooltipContent = formatHotkeys(keys, title);
    logService.tooltip('hotkeyTooltip content updated:', tooltipContent);
  }

  updateTooltipContent(param);

  const unsubscribe = gameSettingsState.subscribe(settings => {
    let keys, title;
    if (typeof param === 'string') {
      keys = settings.keybindings[/** @type {import('#lib/stores/gameSettingsTypes.ts').KeybindingAction} */ (param)];
      title = undefined;
    } else if (param && typeof param === 'object') {
      if ('key' in param && param.key) {
        keys = [param.key];
      } else if ('action' in param && param.action) {
        keys = settings.keybindings[param.action];
      }
      title = param.title;
    }
    tooltipContent = formatHotkeys(keys, title);
  });

  /** @param {MouseEvent} event */
  const mouseOver = (event) => {
    if (tooltipContent) {
      logService.tooltip('hotkeyTooltip mouseOver: scheduling tooltip show for owner', node);
      tooltipState.scheduleShow(tooltipContent, event.pageX + 10, event.pageY + 10, 700, node);
    }
  };

  /** @param {MouseEvent} event */
  const mouseMove = (event) => {
    tooltipState.move(event.pageX + 10, event.pageY + 10);
  };

  const mouseLeave = () => {
    logService.tooltip('hotkeyTooltip mouseLeave: hiding tooltip');
    tooltipState.hide();
  };

  node.addEventListener('mouseover', mouseOver);
  node.addEventListener('mousemove', mouseMove);
  node.addEventListener('mouseleave', mouseLeave);

  return {
    /**
     * @param {import('#lib/stores/gameSettingsTypes.ts').KeybindingAction | {key: string, title?: string} | string} newParam
     */
    update(newParam) {
      param = newParam;
      updateTooltipContent(newParam);
    },
    destroy() {
      logService.tooltip('hotkeyTooltip destroyed for node:', node);
      node.removeEventListener('mouseover', mouseOver);
      node.removeEventListener('mousemove', mouseMove);
      node.removeEventListener('mouseleave', mouseLeave);
      unsubscribe();
      node.title = originalTitle;

      // Cancel any scheduled tooltips for this specific node
      tooltipState.cancelForOwner(node);

      // Also attempt to hide any active tooltip if it belongs to this node
      tooltipState.hideIfOwner(node);
    }
  };
}

