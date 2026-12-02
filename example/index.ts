// Handlers must be registered before the root component, so they exist when
// Android starts the app in the background to serve an agent call.
import './appfunctions.handlers';

import { registerRootComponent } from 'expo';

import App from './App';

registerRootComponent(App);
