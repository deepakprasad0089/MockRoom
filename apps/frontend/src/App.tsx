import "../styles/globals.css"
import {Form} from "./components/Form"
import {Interview} from "./components/Interview"
import {Result} from "./components/Result"
import {BrowserRouter, Navigate, Route, Routes} from "react-router-dom"
import {Toaster} from "sonner"


export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Form />} />
        <Route path="/interview/:interviewId" element={<Interview />} />
        <Route path="/result/:interviewId" element={<Result />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster position="bottom-left"/>
    </BrowserRouter>
  );
}

export default App; 
