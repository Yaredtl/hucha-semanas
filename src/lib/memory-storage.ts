/** Storage en memoria: plan B si localStorage no esta disponible (y para los tests). */
export class MemoryStorage implements Storage {
  private map = new Map<string, string>()
  get length() {
    return this.map.size
  }
  clear() {
    this.map.clear()
  }
  getItem(key: string) {
    return this.map.get(key) ?? null
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null
  }
  removeItem(key: string) {
    this.map.delete(key)
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value))
  }
}

/**
 * Devuelve window.localStorage si se puede acceder a el; si no (cookies bloqueadas,
 * sandbox, politicas del navegador), un Storage en memoria y volatile=true para avisar.
 * Solo se prueba la lectura: un almacenamiento lleno sigue siendo el bueno (save() ya
 * informa del error de cuota) y no debe esconder los datos existentes.
 */
export function resolveStorage(): { storage: Storage; volatile: boolean } {
  try {
    const ls = window.localStorage
    ls.getItem('hucha-semanas:probe')
    return { storage: ls, volatile: false }
  } catch {
    return { storage: new MemoryStorage(), volatile: true }
  }
}
