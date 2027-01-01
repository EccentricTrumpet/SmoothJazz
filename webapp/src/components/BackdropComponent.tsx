import { motion } from "framer-motion";
import { FC } from "react";
import { Styles } from "../Constants";

interface Inputs { children: React.ReactNode; onClick: () => void; }
export const BackdropComponent: FC<Inputs> = ({ children, onClick = () => {} }) =>
  <motion.div
    onClick={onClick}
    style={{ ...Styles.window, ...Styles.center, top: 0, left: 0, zIndex: 200, backgroundColor: "rgba(0, 0, 0, 0.7)" }}
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
  >
    {children}
  </motion.div>
