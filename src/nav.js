// Navegação sem recarregar a página (o áudio continua tocando).
export function navigate(path) {
  history.pushState({}, '', path);
  dispatchEvent(new PopStateEvent('popstate'));
}
