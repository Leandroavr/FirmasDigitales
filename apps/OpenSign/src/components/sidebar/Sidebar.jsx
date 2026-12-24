import { useState, useEffect } from "react";
import Menu from "./Menu";
import Submenu from "./SubMenu";
import dp from "../../assets/images/dp.png";
import sidebarList, { subSetting } from "../../json/menuJson";
import { useNavigate } from "react-router";
import { useDispatch, useSelector } from "react-redux";
import { useWindowSize } from "../../hook/useWindowSize";
import {
  setSelectedMenu,
  toggleSidebar
} from "../../redux/reducers/sidebarReducer";

const Sidebar = () => {
  const { width } = useWindowSize();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const isOpen = useSelector((state) => state.sidebar.isOpen);
  const [menuList, setmenuList] = useState([]);
  const [submenuOpen, setSubmenuOpen] = useState(false);
  const username = localStorage.getItem("username");
  const image = localStorage.getItem("profileImg") || dp;
  const tenantname = localStorage.getItem("Extand_Class")
    ? JSON.parse(localStorage.getItem("Extand_Class"))?.[0]?.Company
    : "";

  useEffect(() => {
    if (localStorage.getItem("accesstoken")) {
      menuItem();
    }
  }, []);

  const closeSidebar = () => {
    dispatch(setSelectedMenu(true));
    if (width <= 1023) {
      dispatch(toggleSidebar(false));
    }
  };

  const menuItem = async () => {
    try {
      if (localStorage.getItem("defaultmenuid")) {
        const Extand_Class = localStorage.getItem("Extand_Class");
        const extClass = Extand_Class && JSON.parse(Extand_Class);
        const userRole = extClass?.[0]?.UserRole || "contracts_User";
        // El apartado Ajustes y Documentos de otros usuarios sólo están permitidos para el admin (contracts_Admin o contracts_OrgAdmin)
        const isGeneralAdmin = userRole === "contracts_Admin" || userRole === "contracts_OrgAdmin";
        const isSecretary = userRole === "contracts_Secretary";
        const bossName = extClass?.[0]?.BossPtr?.Name || "mi Jefe";

        let newSidebarList = sidebarList
          .map((item) => {
            if (item.title === "Templates") {
              return null; // Ocultado a solicitud
            }
            if (item.title === "Other Documents" && !isGeneralAdmin) {
              return null;
            }
            // Si es secretaria: ocultar "Firmar usted mismo" (la secretaria nunca firma)
            if (isSecretary && (item.title === "Sign yourself" || item.objectId === "sHAnZphf69")) {
              return null;
            }
            // Si es secretaria: en sus documentos propios se oculta "Need your sign"
            if (isSecretary && item.title === "Documents" && item.children) {
              return {
                ...item,
                title: "Mis Documentos",
                children: item.children.filter(
                  (c) => c.title !== "Need your sign" && c.objectId !== "4Hhwbp482K"
                )
              };
            }
            if (item.title !== "Settings") return item;
            if (isGeneralAdmin) {
              return {
                ...item,
                children: [
                  {
                    icon: "fa-light fa-users fa-fw",
                    title: "Users",
                    target: "_self",
                    pageType: "",
                    description: "",
                    objectId: "users"
                  },
                  {
                    icon: "fa-light fa-sliders fa-fw",
                    title: "Plataforma",
                    target: "_self",
                    pageType: "",
                    description: "",
                    objectId: "platform-settings"
                  }
                ]
              };
            }
            // Para todos los demás roles (usuarios u otros administradores), no se muestra Ajustes
            return null;
          })
          .filter(Boolean);

        // Si es secretaria: inyectar el bloque de supervisión y gestión del Jefe
        if (isSecretary) {
          const bossDocumentsBlock = {
            icon: "fa-light fa-briefcase",
            title: `Docs de ${bossName}`,
            target: "_self",
            pageType: null,
            description: "",
            objectId: null,
            children: [
              {
                icon: "fa-light fa-signature",
                title: "Necesitan su firma",
                target: "_self",
                pageType: "report",
                description: "",
                objectId: "boss_need_your_sign"
              },
              {
                icon: "fa-light fa-file-pen",
                title: "Por preparar",
                target: "_self",
                pageType: "report",
                description: "",
                objectId: "boss_delegated"
              },
              {
                icon: "fa-light fa-tasks",
                title: "En progreso",
                target: "_self",
                pageType: "report",
                description: "",
                objectId: "boss_in_progress"
              },
              {
                icon: "fa-light fa-check-circle",
                title: "Completados",
                target: "_self",
                pageType: "report",
                description: "",
                objectId: "boss_completed"
              },
              {
                icon: "fa-light fa-times-circle",
                title: "Rechazados",
                target: "_self",
                pageType: "report",
                description: "",
                objectId: "boss_declined"
              },
              {
                icon: "fa-light fa-hourglass-end",
                title: "Expirados",
                target: "_self",
                pageType: "report",
                description: "",
                objectId: "boss_expired"
              }
            ]
          };
          const docIndex = newSidebarList.findIndex(
            (it) => it.title === "Mis Documentos" || it.title === "Documents"
          );
          if (docIndex !== -1) {
            newSidebarList.splice(docIndex + 1, 0, bossDocumentsBlock);
          } else {
            newSidebarList.push(bossDocumentsBlock);
          }
        }
        setmenuList(newSidebarList);
      }
    } catch (e) {
      console.error("Problem", e);
    }
  };

  const toggleSubmenu = (title) => {
    dispatch(setSelectedMenu(false));
    setSubmenuOpen({ [title]: !submenuOpen[title] });
  };

  const handleMenuItem = () => {
    dispatch(setSelectedMenu(true));
    closeSidebar();
    setSubmenuOpen({});
  };
  const handleProfile = () => {
    closeSidebar();
    navigate("/profile");
  };
  return (
    <aside
      className={`absolute max-lg:min-h-screen lg:relative bg-base-100 overflow-y-auto transition-all z-[500] shadow-lg hide-scrollbar
     ${isOpen ? "w-full md:w-64" : "w-0"}`}
    >
      <div className="flex px-2 py-3 gap-2 items-center shadow-md">
        <div
          onClick={() => handleProfile()}
          className="w-[75px] h-[75px] rounded-full ring-[2px] ring-offset-2 ring-gray-400 overflow-hidden cursor-pointer"
        >
          <img
            className="w-full h-full object-contain"
            src={image}
            alt="Profile"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = dp;
              try { localStorage.removeItem("profileImg"); } catch (err) {}
            }}
          />
        </div>
        <div>
          <p
            onClick={handleProfile}
            className="text-[14px] font-bold text-base-content cursor-pointer"
          >
            {username}
          </p>
          {/* <p
            onClick={handleProfile}
            className={`cursor-pointer text-[12px] text-base-content ${
              tenantname ? "mt-2" : ""
            }`}
          >
            {tenantname}
          </p> */}
        </div>
      </div>
      <nav
        className="op-menu op-menu-sm"
        aria-label="OpenSign Sidebar Navigation"
      >
        <ul
          className="text-sm"
          role="menubar"
          aria-label="OpenSign Sidebar Navigation"
        >
          {menuList.map((item) =>
            !item.children ? (
              <Menu
                key={item.title}
                item={item}
                isOpen={isOpen}
                closeSidebar={handleMenuItem}
              />
            ) : (
              <Submenu
                key={item.title}
                item={item}
                closeSidebar={closeSidebar}
                toggleSubmenu={toggleSubmenu}
                submenuOpen={submenuOpen}
              />
            )
          )}
        </ul>
      </nav>
    </aside>
  );
};

export default Sidebar;
