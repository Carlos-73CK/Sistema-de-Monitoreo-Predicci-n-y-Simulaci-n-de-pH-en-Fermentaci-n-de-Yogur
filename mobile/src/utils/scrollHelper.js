import { Platform } from 'react-native';

/**
 * Desplaza suavemente un ScrollView (y la ventana en Web) hacia la parte superior
 * para asegurar que mensajes de error, validación o éxito queden visibles al usuario.
 * @param {React.RefObject} scrollRef
 */
export function scrollToTop(scrollRef) {
  const ejecutarScroll = () => {
    try {
      if (scrollRef && scrollRef.current) {
        if (typeof scrollRef.current.scrollTo === 'function') {
          scrollRef.current.scrollTo({ x: 0, y: 0, animated: true });
        } else if (typeof scrollRef.current.scrollToOffset === 'function') {
          scrollRef.current.scrollToOffset({ offset: 0, animated: true });
        }
      }
      if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (_) {}
  };

  ejecutarScroll();
  setTimeout(ejecutarScroll, 60);
}
