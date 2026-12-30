
import { useWindowDimensions } from 'react-native';

export function useResponsive() {
  const { width, height, scale, fontScale } = useWindowDimensions();

  const isSmallPhone = width < 360;
  const isPhone = width < 600;
  const isTablet = width >= 600;
  const isLargeTablet = width >= 900;

  const horizontalPadding = isSmallPhone
    ? 12
    : isPhone
      ? 16
      : isLargeTablet
        ? 32
        : 24;

  // Keep reading widths comfortable on tablets and larger displays.
  const contentMaxWidth = isLargeTablet ? 960 : isTablet ? 760 : undefined;

  // Larger accessibility text needs more room, not more columns.
  const columns =
    fontScale >= 1.3
      ? 1
      : isLargeTablet
        ? 3
        : isTablet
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
    isLargeTablet,
    horizontalPadding,
    contentMaxWidth,
    columns,
  };
}
