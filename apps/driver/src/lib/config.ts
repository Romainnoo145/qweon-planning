// Configuratie tijdens het draaien, uit app.config.ts (`extra`). Faalt hard als het API-adres
// ontbreekt: dan is de build verkeerd gemaakt.
import Constants from 'expo-constants';
import { z } from 'zod';

const extraSchema = z.object({
  apiUrl: z.string().url(),
  appEnv: z.enum(['development', 'preview', 'production']),
});

export const config = extraSchema.parse(Constants.expoConfig?.extra ?? {});
