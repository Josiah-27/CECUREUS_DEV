
import { useWindowDimensions } from 'react-native';

export function useResponsive() {
  const { width, height, scale, fontScale } = useWindowDimensions();

  const isSmallPhone = width < 360;
  const isPhone = width < 600;
  const isTablet = width >= 600;

  const horizontalPadding = isSmallPhone ? 12 : isTablet ? 24 : 16;

  const contentMaxWidth = isTablet ? 900 : undefined;

  const columns = isTablet
    ? 3
    : isSmallPhone || fontScale >= 1.3
      ? 2
      : 2;

  return {
    width,
    height,
    scale,
    fontScale,
    isSmallPhone,
    isPhone,
    isTablet,
    horizontalPadding,
    contentMaxWidth,
    columns,
  };
}
