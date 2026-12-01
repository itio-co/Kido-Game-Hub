import { godAccess } from './access';
import { hasGodPet } from './floatState';

/** True when this device may use God mode: GET /me actions include `god_pet:use`. */
export async function godSessionActive(): Promise<boolean> {
  const access = await godAccess();
  return hasGodPet(access?.actions);
}
