import { BrowserRouter } from "react-router-dom";
import AppRoutes from "./routes/routes";
import InstalarApp from "./components/InstalarApp";
import AvisoConexion from "./components/AvisoConexion";


function App() {
  return (

    <BrowserRouter>
      <AppRoutes></AppRoutes>
      <InstalarApp />
      <AvisoConexion />
    </BrowserRouter>

  )
}

export default App;
