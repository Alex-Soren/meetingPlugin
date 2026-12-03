import { theme, type ThemeConfig } from 'antd'

/**
 * 设计 token（液态玻璃 · 深色材质）
 *
 * 材质本身在 glass.css 的 CSS 变量里, 这里是 antd ConfigProvider 的同值映射。
 * 关键: 容器背景设为透明, 让 antd 组件放在玻璃面板上时透出材质,
 * 而不是画一块自己的实心底把玻璃盖掉。
 */

export const colors = {
  /** 强调色 teal */
  accent: '#0e9f8f',
  accentHover: '#14b3a1',
  accentSoft: 'rgb(14 159 143 / 0.2)',
  /** 危险操作(离开/静音关闭) */
  danger: '#e5484d',
  /** 玻璃上的主文字 */
  ink: '#f5f6f8',
  /** 次级文字(不低于 0.78, 保证对深色玻璃的对比度) */
  ink2: 'rgb(255 255 255 / 0.78)',
  ink3: 'rgb(255 255 255 / 0.6)',
  /** 玻璃底色(antd 组件自身的背景/边框基于它) */
  glassBase: '#12141a',
}

export const radius = {
  card: 18,
  control: 10,
  dock: 18,
}

/** antd 5 全局主题: 暗色算法 + 透明容器, 组件落在玻璃上 */
export const antdTheme: ThemeConfig = {
  algorithm: theme.darkAlgorithm,
  token: {
    colorPrimary: colors.accent,
    colorInfo: colors.accent,
    colorSuccess: colors.accent,
    colorError: colors.danger,
    colorBgBase: colors.glassBase,
    colorTextBase: colors.ink,
    colorText: colors.ink,
    colorTextSecondary: colors.ink2,
    colorTextTertiary: colors.ink3,
    colorBorder: 'rgb(255 255 255 / 0.18)',
    colorBorderSecondary: 'rgb(255 255 255 / 0.1)',
    borderRadius: radius.control,
    fontSize: 14,
    controlHeight: 36,
    fontFamily:
      "-apple-system, 'SF Pro Text', 'PingFang SC', 'Microsoft YaHei', 'Segoe UI', sans-serif",
  },
  components: {
    // 玻璃上的面板类组件: 背景透明, 只留材质透出。
    // 每个键都对照过 antd 5.8.2 各组件 ComponentToken 的真实定义:
    // colorBgElevated / colorBgContainer / colorTextDescription 属于全局 AliasToken, 对所有组件合法;
    // Collapse / Table / Empty 的 ComponentToken 为空, 它们的背景只能在 CSS 里覆盖。
    Modal: {
      contentBg: 'transparent',
      headerBg: 'transparent',
      titleFontSize: 16,
    },
    Drawer: { colorBgElevated: 'transparent' },
    Card: { colorBgContainer: 'transparent' },
    Menu: {
      itemBg: 'transparent',
      itemSelectedBg: colors.accentSoft,
      itemSelectedColor: colors.accent,
      itemHoverBg: 'rgb(255 255 255 / 0.06)',
      itemBorderRadius: radius.control,
    },
    Tabs: {
      itemHoverColor: colors.ink,
      itemSelectedColor: colors.accent,
      inkBarColor: colors.accent,
    },
    Segmented: {
      itemColor: colors.ink2,
      itemHoverColor: colors.ink,
      itemSelectedBg: 'rgb(255 255 255 / 0.14)',
    },
    List: { colorBgContainer: 'transparent' },
    // Popover / Tooltip / 下拉浮层: 浮在玻璃之上, 需要自己的不透明底
    Popover: { colorBgElevated: 'rgb(30 33 42 / 0.98)' },
    Tooltip: { colorBgSpotlight: 'rgb(30 33 42 / 0.96)' },
    Dropdown: { colorBgElevated: 'rgb(30 33 42 / 0.98)' },
    Select: { colorBgElevated: 'rgb(30 33 42 / 0.98)' },
    DatePicker: { colorBgElevated: 'rgb(30 33 42 / 0.98)' },
    Message: { colorBgElevated: 'rgb(30 33 42 / 0.98)' },
  },
}

/** 音量 → 说话人边框强度插值（静默无边/低音量 1px 40%/活跃 2px 100%+光晕） */
export function speakerBorder(audioLevel: number): string {
  const t = Math.min(1, audioLevel * 2.5)
  if (t <= 0.02) return 'none'
  const width = (1 + t).toFixed(2)
  const alpha = (0.4 + 0.6 * t).toFixed(2)
  const glow = (18 * t).toFixed(0)
  return `${width}px solid rgba(14, 159, 143, ${alpha}), 0 0 ${glow}px rgba(14, 159, 143, ${alpha})`
}
