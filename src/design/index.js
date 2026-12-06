import '../main.js';
import './visual.css';
import './compra.css';
import './redesign.css';
import { installPurchasePanels } from './paineis.js';
import { installCompositions } from './composicoes.js';

const app = document.getElementById('app');
installPurchasePanels(app);
installCompositions(app);
