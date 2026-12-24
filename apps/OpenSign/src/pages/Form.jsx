import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useLocation } from "react-router";
import { formJson } from "../json/FormJson";
import Parse from "parse";
import Alert from "../primitives/Alert";
import SelectFolder from "../components/shared/fields/SelectFolder";
import SignersInput from "../components/shared/fields/SignersInput";
import PageNotFound from "./PageNotFound";
import { SaveFileSize } from "../constant/saveFileSize";
import {
  generatePdfName,
  generateTitleFromFilename,
  getSecureUrl,
  toDataUrl,
  decryptPdf,
  base64ToFile,
  getFileAsArrayBuffer,
  removeTrailingSegment,
  getProjectsApi
} from "../constant/Utils";
import { PDFDocument } from "pdf-lib";
import axios from "axios";
import {
  maxFileSize,
  maxDescriptionLength,
  maxNoteLength,
  maxTitleLength
} from "../constant/const";
import ModalUi from "../primitives/ModalUi";
import { Tooltip } from "react-tooltip";
import Loader from "../primitives/Loader";
import { useTranslation } from "react-i18next";
import { useDispatch } from "react-redux";
import { sessionStatus } from "../redux/reducers/userReducer";
import { withSessionValidation } from "../utils";
import {
  clearAcroFields,
  isPdfPasswordProtected
} from "../utils/acroFieldExtractor";
import { usePlatformConfig, getCategoriesForProjectType } from "../context/PlatformConfigContext";

// `Form` render all type of Form on this basis of their provided in path
function Form() {
  const { id } = useParams();

  const config = formJson[id];
  if (config) {
    return <Forms {...config} />;
  } else {
    return <PageNotFound prefix={"Form"} />;
  }
}

const Forms = (props) => {
  const { platformConfig } = usePlatformConfig();
  const activeDocTypes = (platformConfig?.documentTypes || []).filter((d) => d.active !== false);
  const defaultDocType = activeDocTypes[0]?.name || "Contrato internacional";
  const defaultExpDays = Number(platformConfig?.defaultExpirationDays) || 15;
  const defaultRemDays = Number(platformConfig?.defaultReminderDays) || 5;

  const appName = platformConfig?.platformName || "OpenSign™";
  const { t } = useTranslation();
  const abortController = new AbortController();
  const inputFileRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const [projectsList, setProjectsList] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState(
    location.state?.projectId || ""
  );
  const selectedProjectObj = projectsList.find((p) => p.objectId === selectedProjectId);
  const activeProjectCategories = getCategoriesForProjectType(
    selectedProjectObj?.projectType || "",
    platformConfig
  ).filter((c) => c.active !== false);
  const defaultProjectCategory = activeProjectCategories[0]?.name || "Contrato Principal";

  const [selectedDocCategory, setSelectedDocCategory] = useState(
    location.state?.documentCategory || defaultProjectCategory
  );

  useEffect(() => {
    if (selectedProjectId && activeProjectCategories.length > 0) {
      const exists = activeProjectCategories.some((c) => c.name === selectedDocCategory);
      if (!exists) {
        setSelectedDocCategory(activeProjectCategories[0].name);
      }
    }
  }, [selectedProjectId, selectedProjectObj?.projectType]);
  const [signers, setSigners] = useState([]);
  const [folder, setFolder] = useState({ ObjectId: "", Name: "" });
  const [formData, setFormData] = useState({
    Name: "",
    DocumentType: defaultDocType,
    Description: "",
    Note: "",
    TimeToCompleteDays: defaultExpDays,
    SendinOrder: "false",
    SendInOrderStrict: "false",
    password: "",
    file: "",
    remindOnceInEvery: defaultRemDays,
    autoreminder: false,
    IsEnableOTP: "false",
    IsTourEnabled: "false",
    NotifyOnSignatures: true,
    Bcc: [],
    Cc: [],
    RedirectUrl: "",
    AllowModifications: false
  });
  const [fileupload, setFileUpload] = useState("");
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [fileload, setfileload] = useState(false);
  const [percentage, setpercentage] = useState(0);
  const [isReset, setIsReset] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isAlert, setIsAlert] = useState({ type: "success", message: "" });
  const [isSubmit, setIsSubmit] = useState(false);
  const [isPassword, setIsPassword] = useState(false);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [isCorrectPass, setIsCorrectPass] = useState(true);
  const [isAdvanceOpt, setIsAdvanceOpt] = useState(false);
  const [bcc, setBcc] = useState([]);
  const [cc, setCc] = useState([]);
  const pensList = ["blue", "red", "black"];
  const [selectedColors, setSelectedColors] = useState(pensList);

  const handleStrInput = (e) => {
    setIsCorrectPass(true);
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };
  const extUserData =
    localStorage.getItem("Extand_Class") &&
    JSON.parse(localStorage.getItem("Extand_Class"))?.[0];
  const sendinorder =
    extUserData?.SendinOrder === true ? "true" : "false";
  const istourenabled =
    extUserData?.IsTourEnabled !== undefined &&
    extUserData?.IsTourEnabled === false
      ? "false"
      : "true";
  const fileSize = maxFileSize;
  const secretaryUser = extUserData?.SecretaryUser;
  const hasSecretary = Boolean(secretaryUser?.objectId);
  const secretaryName = secretaryUser?.Name || "Secretaría";

  useEffect(() => {
    if (extUserData?.UserRole === "contracts_Secretary" && props.title === "Sign Yourself") {
      navigate("/form/8mZzFxbG1z", { replace: true });
    }
  }, [props.title]);

  useEffect(() => {
    handleReset();
    return () => abortController.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.title]);

  useEffect(() => {
    initializeValues();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const initializeValues = async () => {
    try {
      setFormData((obj) => ({
        ...obj,
        NotifyOnSignatures: true,
        SendinOrder: sendinorder,
        IsTourEnabled: istourenabled
      }));
    } finally {
      setIsInitializing(false);
    }
  };

  // `removeFile` is used to reset progress, percentage and remove file if exists
  const removeFile = (e) => {
    setfileload(false);
    setpercentage(0);
    if (e) {
      e.target.value = "";
    }
  };
  useEffect(() => {
    if (props.title !== "New Template") {
      getProjectsApi({ status: "All" })
        .then((res) => {
          if (Array.isArray(res)) setProjectsList(res);
        })
        .catch(() => {});
    }
  }, [props.title]);

  const handleFileInput = withSessionValidation(async (e) => {
    setpercentage(0);
    try {
      const files = Array.from(e.target.files);
      const nonPdfFiles = files.filter(
        (f) => f.type !== "application/pdf" && !f.name.toLowerCase().endsWith(".pdf")
      );
      if (nonPdfFiles.length > 0) {
        alert(t("only-pdf-allowed") || "Solo se permiten archivos en formato PDF.");
        setFileUpload("");
        setSelectedFiles([]);
        removeFile(e);
        return;
      }
      const filesNameArr = files.map((f) => f.name);
      setSelectedFiles(filesNameArr);
      if (!files.length) {
        alert(t("file-alert-2"));
        return;
      }
      // setFormData((prev) => ({ ...prev, file: files[0] }));
      const totalBytes = Math.round(files.reduce((sum, f) => sum + f.size, 0)); // in bytes
      const fileSizeBytes = fileSize * 1024 * 1024;
      if (totalBytes > fileSizeBytes) {
        alert(`${t("file-alert-1")} ${fileSize} MB`);
        setFileUpload("");
        setSelectedFiles([]);
        removeFile(e);
        return;
      }

      const pdfBuffers = [];
      for (const file of files) {
        setFormData((prev) => ({ ...prev, file: file }));
        if (file.type === "application/pdf") {
          try {
            const buffer = await getFileAsArrayBuffer(file);
            await isPdfPasswordProtected(buffer);
            const newBuffer = await clearAcroFields(buffer); // best effort cleanup to prevent stale data
            pdfBuffers.push(newBuffer);
          } catch (err) {
            if (err?.message?.includes("is encrypted")) {
              try {
                setIsDecrypting(true);
                const pdfFile = await decryptPdf(file, "");
                setIsDecrypting(false);
                setfileload(true);
                const res = await getFileAsArrayBuffer(pdfFile);
                const newBuffer = await clearAcroFields(res); // best effort cleanup to prevent stale data
                pdfBuffers.push(newBuffer);
              } catch (err) {
                removeFile(e);
                if (err?.response?.status === 401) {
                  const password = prompt(
                    `PDF "${file.name}" is password-protected. Enter password:`
                  );

                  if (password) {
                    try {
                      const pdfFile = await decryptPdf(file, password);
                      setIsDecrypting(false);
                      setfileload(true);
                      const res = await getFileAsArrayBuffer(pdfFile);
                      const newBuffer = await clearAcroFields(res); // best effort cleanup to prevent stale data
                      pdfBuffers.push(newBuffer);
                    } catch (err) {
                      console.error(
                        "Incorrect password or decryption failed",
                        err
                      );
                      setSelectedFiles(
                        filesNameArr.filter((f) => f !== file.name)
                      );
                      setIsDecrypting(false);
                      setfileload(false);
                      removeFile(e);
                      alert(
                        t("incorrect-password-for-file", { file: file.name })
                      );
                      return;
                    }
                  } else {
                    console.error("Password not provided");
                    setSelectedFiles(
                      filesNameArr.filter((f) => f !== file.name)
                    );
                    setIsDecrypting(false);
                    setfileload(false);
                    removeFile(e);
                    return;
                  }
                } else {
                  console.error("File upload error: ", err?.response);
                  setIsDecrypting(false);
                  e.target.value = "";
                  removeFile(e);
                  return;
                }
              }
            } else {
              console.error("File upload error: ", err);
              removeFile(e);
              return;
            }
          }
        } else if (file.type.includes("image/")) {
          const image = await toDataUrl(file);
          const pdfDoc = await PDFDocument.create();
          const embed =
            file.type === "image/png"
              ? await pdfDoc.embedPng(image)
              : await pdfDoc.embedJpg(image);
          const page = pdfDoc.addPage([embed.width, embed.height]);
          page.drawImage(embed, {
            x: 0,
            y: 0,
            width: embed.width,
            height: embed.height
          });
          const bytes = await pdfDoc.save({ useObjectStreams: false });
          pdfBuffers.push(bytes);
        } else if (
          file.type ===
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
          file.name.toLowerCase().endsWith(".docx")
        ) {
          try {
            const baseApi = localStorage.getItem("baseUrl") || "";
            const url = removeTrailingSegment(baseApi) + "/docxtopdf";
            let fd = new FormData();
            fd.append("file", file);
            setfileload(true);
            setpercentage(0);
            const config = {
              headers: {
                "content-type": "multipart/form-data",
                sessiontoken: Parse.User.current().getSessionToken()
              },
              signal: abortController.signal,
              onUploadProgress: (progressEvent) => {
                if (progressEvent.total) {
                  const percentCompleted = Math.round(
                    (progressEvent.loaded * 100) / progressEvent.total
                  );
                  setpercentage(percentCompleted);
                }
              }
            };
            const res = await axios.post(url, fd, config);
            if (res.data?.url) {
              const pdfRes = await axios.get(res.data.url, {
                responseType: "arraybuffer"
              });
              pdfBuffers.push(pdfRes.data);
            }
            setfileload(false);
          } catch (err) {
            setfileload(false);
            removeFile(e);
            console.error("Docx to PDF conversion error: ", err);
            const error = t("docx-error");
            if (err?.code === 209) {
              dispatch(sessionStatus(false));
            } else {
              alert(error);
            }
            return;
          }
        }
      }

      if (!pdfBuffers.length) {
        alert(t("file-alert-2"));
        setSelectedFiles([]);
        return;
      }

      setfileload(true);
      const merged = await PDFDocument.create();
      for (const bytes of pdfBuffers) {
        const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const pages = await merged.copyPages(doc, doc.getPageIndices());
        pages.forEach((p) => merged.addPage(p));
      }

      const pdfBytes = await merged.save({ useObjectStreams: false });
      const name = generatePdfName(16);
      const pdfName = `${name}.pdf`;
      let uploadedUrl = "";
      const parseFile = new Parse.File(
        pdfName,
        [...pdfBytes],
        "application/pdf"
      );
      const response = await parseFile.save({
        progress: (progressValue, loaded, total) => {
          if (progressValue !== null) {
            const percentCompleted = Math.round((loaded * 100) / total);
            setpercentage(percentCompleted);
          }
        }
      });
      if (response.url()) {
        const fileRes = await getSecureUrl(response.url());
        if (fileRes.url) {
          uploadedUrl = fileRes.url;
        }
      }
      if (uploadedUrl) {
        const tenantId = localStorage.getItem("TenantId");
        const userId = extUserData?.UserId?.objectId;
        SaveFileSize(pdfBytes.byteLength, uploadedUrl, tenantId, userId);
        setFileUpload(uploadedUrl);
        setfileload(false);
        const title = generateTitleFromFilename(filesNameArr?.[0]);
        setFormData((obj) => ({ ...obj, Name: title }));
        removeFile(e);
      } else {
        setfileload(false);
        removeFile(e);
        setSelectedFiles([]);
      }
    } catch (error) {
      console.error("Document save form error: ", error);
      if (error?.code === 209) {
        dispatch(sessionStatus(false));
      } else {
        alert(error.message);
      }
      setSelectedFiles([]);
      removeFile(e);
    }
  });
  // `isValidURL` is used to check valid webhook url
  function isValidURL(value) {
    try {
      const url = new URL(value);
      return url.protocol === "https:" || url.protocol === "http:";
    } catch (error) {
      return false;
    }
  }
  const handleSubmit = withSessionValidation(async (e, isDelegate = false) => {
    e.preventDefault();
    e.stopPropagation();
    if (fileupload) {
      if (formData?.Name?.length > maxTitleLength) {
        alert(t("title-length-alert"));
        return;
      }
      if (formData?.Note?.length > maxNoteLength) {
        alert(t("note-length-alert"));
        return;
      }
      if (formData?.Description?.length > maxDescriptionLength) {
        alert(t("description-length-alert"));
        return;
      }
      if (formData.RedirectUrl && !isValidURL(formData?.RedirectUrl)) {
        alert(t("invalid-redirect-url"));
        return;
      }
      if (
        bcc?.some((b) => (b?.Email || "").toLowerCase().trim() === "admin@brascuba.cu") ||
        cc?.some((c) => (c?.Email || "").toLowerCase().trim() === "admin@brascuba.cu")
      ) {
        alert("No se puede enviar a firmar al Administrador General.");
        return;
      }
      setIsSubmit(true);
      try {
        const currentUser = Parse.User.current();
        const object = new Parse.Object(props.Cls);
        object.set("Name", formData?.Name);
        if (!selectedProjectId) {
          object.set(
            "DocumentType",
            formData?.DocumentType || defaultDocType
          );
        }
        object.set("Description", formData?.Description);
        const defaultNote =
          props.title === "Sign Yourself"
            ? "Nota personal"
            : "Por favor, revise y firme este documento";
        const finalNote =
          formData?.Note && formData.Note.trim() !== ""
            ? formData.Note.trim()
            : defaultNote;
        object.set("Note", finalNote);
        if (props.title === "Request Signatures") {
          if (
            extUserData?.TenantId?.RequestBody &&
            extUserData?.TenantId?.RequestSubject
          ) {
            object.set("RequestBody", extUserData?.TenantId?.RequestBody);
            object.set("RequestSubject", extUserData?.TenantId?.RequestSubject);
            object.set(
              "EmailEditorType",
              extUserData?.TenantId?.EmailEditorType
            );
          }
        }
        if (props.title !== "Sign Yourself") {
          const isChecked = formData.SendinOrder === "false" ? false : true;
          const isTourEnabled =
            formData?.IsTourEnabled === "false" ? false : true;
          const remindOnceInEvery = parseInt(formData.remindOnceInEvery);
          const TimeToCompleteDays = parseInt(formData?.TimeToCompleteDays);
          const AutomaticReminders = formData.autoreminder;
          const reminderCount = TimeToCompleteDays / remindOnceInEvery;
          if (AutomaticReminders && reminderCount > 15) {
            alert(t("only-15-reminder-allowed"));
            return;
          }
          object.set("SendinOrder", isChecked);
          // Strict-order is only meaningful when SendinOrder is true.
          object.set(
            "SendInOrderStrict",
            isChecked && formData.SendInOrderStrict === "true"
          );
          object.set("AutomaticReminders", AutomaticReminders);
          object.set("RemindOnceInEvery", remindOnceInEvery);
          object.set("IsTourEnabled", isTourEnabled);
          object.set("TimeToCompleteDays", TimeToCompleteDays);
          object.set("PenColors", selectedColors);

          object.set("AllowModifications", false);
          object.set("IsEnableOTP", false);
          if (formData.NotifyOnSignatures !== undefined) {
            object.set("NotifyOnSignatures", formData.NotifyOnSignatures);
          } else {
            object.set("NotifyOnSignatures", true);
          }
          if (formData?.RedirectUrl) {
            object.set("RedirectUrl", formData.RedirectUrl);
          }
        }
        object.set("URL", fileupload);
        object.set("CreatedBy", Parse.User.createWithoutData(currentUser.id));
        if (selectedProjectId) {
          object.set("project", {
            __type: "Pointer",
            className: "contracts_Project",
            objectId: selectedProjectId
          });
          object.set(
            "documentCategory",
            selectedDocCategory || "Contrato Principal"
          );
        } else if (folder && folder.ObjectId) {
          object.set("Folder", {
            __type: "Pointer",
            className: props.Cls,
            objectId: folder.ObjectId
          });
        }
        if (signers && signers.length > 0) {
          object.set("Signers", signers);
        }
        if (bcc && bcc.length > 0) {
          const Bcc = bcc.map((x) => ({
            __type: "Pointer",
            className: "contracts_Contactbook",
            objectId: x.objectId
          }));
          object.set("Bcc", Bcc);
        }
        if (cc && cc.length > 0) {
          const Cc = cc.map((x) => ({
            __type: "Pointer",
            className: "contracts_Contactbook",
            objectId: x.objectId
          }));
          object.set("Cc", Cc);
        }

        const ExtCls = JSON.parse(localStorage.getItem("Extand_Class"));
        object.set("ExtUserPtr", {
          __type: "Pointer",
          className: "contracts_Users",
          objectId: ExtCls[0].objectId
        });
        if (extUserData?.UseNameAsSender) {
          const senderName = extUserData?.Name || "";
          const senderMail = extUserData?.Email || "";
          if (senderName) {
            object.set("SenderName", senderName);
          }
          if (senderMail) {
            object.set("SenderMail", senderMail);
          }
        }
        if (isDelegate && secretaryUser?.objectId) {
          object.set("DelegatedTo", {
            __type: "Pointer",
            className: "contracts_Users",
            objectId: secretaryUser.objectId
          });
          object.set("DelegationStatus", "PENDING_PREPARATION");
          object.set("Status", "Delegated");
        }
        const res = await object.save();
        if (res) {
          if (isDelegate) {
            try {
              await Parse.Cloud.run("delegateDocumentToSecretary", {
                docId: res.id,
                secretaryUserId: secretaryUser.objectId
              });
              setIsAlert({
                type: "success",
                message: `Documento delegado exitosamente a ${secretaryName}.`
              });
            } catch (delErr) {
              console.error("Error delegando a secretaría:", delErr);
            }
            setTimeout(() => {
              navigate("/report/1MwEuxLEkF");
            }, 1200);
            return;
          }
          setSigners([]);
          setBcc([]);
          setCc([]);
          setSelectedColors(pensList);
          setFolder({ ObjectId: "", Name: "" });
          const notifySign =
            extUserData?.NotifyOnSignatures !== undefined
              ? extUserData?.NotifyOnSignatures
              : true;
          setFormData({
            Name: "",
            DocumentType: defaultDocType,
            Description: "",
            Note: "",
            TimeToCompleteDays: defaultExpDays,
            SendinOrder: sendinorder,
            password: "",
            file: "",
            NotifyOnSignatures: notifySign,
            remindOnceInEvery: defaultRemDays,
            autoreminder: false,
            IsEnableOTP: "false",
            IsTourEnabled: istourenabled,
            RedirectUrl: "",
            AllowModifications: false
          });
          setFileUpload("");
          setSelectedFiles([]);
          setpercentage(0);
          navigate(`/${props?.redirectRoute}/${res.id}`);
        }
      } catch (err) {
        console.error("Document save form error: ", err);
        if (err?.code === 209) {
          dispatch(sessionStatus(false));
        } else if (err.message === "only 15 reminder allowed") {
          setIsAlert({
            type: "danger",
            message: t("only-15-reminder-allowed")
          });
        } else {
          setIsAlert({
            type: "danger",
            message: t("something-went-wrong-mssg")
          });
        }
      } finally {
        setTimeout(() => setIsAlert({ type: "success", message: "" }), 1000);
        setIsSubmit(false);
      }
    } else {
      alert(t("file-alert-3"));
    }
  });

  const handleFolder = (data) => {
    setFolder(data);
  };
  const handleSigners = (data) => {
    if (data && data.length > 0) {
      const updateSigners = data.map((x) => ({
        __type: "Pointer",
        className: "contracts_Contactbook",
        objectId: x
      }));
      setSigners(updateSigners);
    }
  };

  const handleBcc = (data) => {
    if (data && data.length > 0) {
      const trimEmail = data.map((item) => ({
        objectId: item?.value,
        Name: item?.label,
        Email: item?.email
      }));
      setBcc(trimEmail);
    }
  };
  const handleCc = (data) => {
    if (data && data.length > 0) {
      const trimEmail = data.map((item) => ({
        objectId: item?.value,
        Name: item?.label,
        Email: item?.email
      }));
      setCc(trimEmail);
    }
  };

  const handleReset = () => {
    setIsReset(true);
    setSigners([]);
    setBcc([]);
    setCc([]);
    setSelectedColors(pensList);
    setFolder({ ObjectId: "", Name: "" });
    const notifySign =
      extUserData?.NotifyOnSignatures !== undefined
        ? extUserData?.NotifyOnSignatures
        : true;
    let obj = {
      Name: "",
      DocumentType: defaultDocType,
      Description: "",
      Note: "",
      TimeToCompleteDays: defaultExpDays,
      SendinOrder: sendinorder,
      password: "",
      file: "",
      remindOnceInEvery: defaultRemDays,
      autoreminder: false,
      IsEnableOTP: "false",
      IsTourEnabled: istourenabled,
      NotifyOnSignatures: notifySign,
      RedirectUrl: "",
      AllowModifications: false
    };
    setFormData(obj);
    removeFile();
    setFileUpload("");
    setSelectedFiles([]);
    setTimeout(() => setIsReset(false), 50);
  };
  const handleCancel = () => {
    navigate("/dashboard/35KBoSgoAK");
  };
  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setIsPassword(false);
    setfileload(true);
    const tenantId = localStorage.getItem("TenantId");
    const userId = extUserData?.UserId?.objectId;
    try {
      const size = formData?.file?.size;
      const name = generatePdfName(16);
      const pdfFile = await decryptPdf(formData?.file, formData?.password);
      setIsDecrypting(false);
      const res = await getFileAsArrayBuffer(pdfFile);
      const newArraybuffer = await clearAcroFields(res); // best effort cleanup to prevent stale data
      const pdfToSave = new Uint8Array(newArraybuffer);
      const parseFile = new Parse.File(name, [...pdfToSave], "application/pdf");
      await parseFile.save({
        progress: (progressValue, loaded, total) => {
          if (progressValue !== null) {
            const percentCompleted = Math.round((loaded * 100) / total);
            setpercentage(percentCompleted);
          }
        }
      });
      // Retrieve the URL of the uploaded file
      if (parseFile.url()) {
        const fileRes = await getSecureUrl(parseFile.url());
        if (fileRes.url) {
          setFileUpload(fileRes.url);
          removeFile();
          const title = generateTitleFromFilename(formData?.file?.name);
          setFormData((obj) => ({ ...obj, password: "", Name: title }));
          SaveFileSize(size, fileRes?.url, tenantId, userId);
          return fileRes.url;
        } else {
          removeFile();
          setFormData((prev) => ({ ...prev, password: "" }));
          setIsDecrypting(false);
          if (inputFileRef.current) {
            inputFileRef.current.value = ""; // Set file input value to empty string
          }
        }
      } else {
        removeFile();
        setFormData((prev) => ({ ...prev, password: "" }));
        setIsDecrypting(false);
        if (inputFileRef.current) {
          inputFileRef.current.value = ""; // Set file input value to empty string
        }
      }
    } catch (err) {
      removeFile();
      if (err?.code === 209) {
        dispatch(sessionStatus(false));
      } else if (err?.response?.status === 401) {
        setIsPassword(true);
        setIsCorrectPass(false);
      } else {
        console.error("File upload error: ", err?.response);
        setFormData((prev) => ({ ...prev, password: "" }));
        setIsDecrypting(false);
        if (inputFileRef.current) {
          inputFileRef.current.value = ""; // Set file input value to empty string
        }
      }
    }
  };
  const handeCloseModal = () => {
    setIsPassword(false);
    setFormData((prev) => ({ ...prev, file: "", password: "" }));
    setIsDecrypting(false);
    setfileload(false);
    if (inputFileRef.current) {
      inputFileRef.current.value = ""; // Set file input value to empty string
    }
  };

  // `handleNotifySignChange` is trigger when user change radio of notify on signatures
  const handleNotifySignChange = (value) => {
    setFormData((obj) => ({ ...obj, NotifyOnSignatures: value }));
  };

  const handleColorsChange = (color) => {
    setSelectedColors((prev) => {
      // If user tries to uncheck the last remaining color → block it
      if (prev.length === 1 && prev.includes(color)) {
        return prev;
      }

      // Normal toggle behavior
      return prev.includes(color)
        ? prev.filter((c) => c !== color) // remove
        : [...prev, color]; // add
    });
  };

  const reminderCustomWarning = (e) => {
    if (!formData.remindOnceInEvery || formData.remindOnceInEvery === 0) {
      return e.target.setCustomValidity(t("input-required"));
    } else {
      return e.target.setCustomValidity(t("reminder-error"));
    }
  };
  return (
    <div
      className={`${isSubmit || isInitializing ? "" : "shadow-md rounded-box my-[2px] p-3 bg-base-100 text-base-content"}`}
    >
      {isAlert?.message && <Alert type={isAlert.type}>{isAlert.message}</Alert>}
      {isSubmit || isInitializing ? (
        <div className="flex flex-col justify-center items-center h-[100vh]">
          <Loader />
        </div>
      ) : (
        <>
          <ModalUi
            isOpen={isPassword}
            handleClose={() => handeCloseModal()}
            title={t("enter-pdf-password")}
          >
            <form onSubmit={handlePasswordSubmit}>
              <div className="px-6 pt-3 pb-2">
                <label className="mb-2 text-xs text-base-content">
                  {t("password")}
                </label>
                <input
                  type="text"
                  name="password"
                  value={formData.password}
                  onChange={(e) => handleStrInput(e)}
                  className="w-full op-input op-input-bordered op-input-sm focus:outline-none hover:border-base-content text-xs"
                  placeholder={t("enter-pdf-password")}
                  onInvalid={(e) =>
                    e.target.setCustomValidity(t("input-required"))
                  }
                  onInput={(e) => e.target.setCustomValidity("")}
                  required
                />
                <p
                  className={`${
                    !isCorrectPass
                      ? "text-red-600"
                      : "text-transparent pointer-events-none"
                  } ml-2 text-[11px] `}
                >
                  {t("correct-password")}
                </p>
              </div>
              <div className="px-6 mb-3">
                <button type="submit" className="op-btn op-btn-primary">
                  {t("submit")}
                </button>
              </div>
            </form>
          </ModalUi>
          <form onSubmit={handleSubmit}>
            <div className="mb-[11px]">
              <h1 className="text-[20px] font-semibold">{t(props?.title)}</h1>
              {props.title === "Sign Yourself" && (
                <div className="text-gray-500 text-xs mt-1">
                  {t("signyour-self-description")}
                </div>
              )}
              {props.title === "Request Signatures" && (
                <div className="text-gray-500 text-xs mt-1">
                  {t("requestsign-description")}
                </div>
              )}
              {props.title === "New Template" && (
                <div className="text-gray-500 text-xs mt-1">
                  {t("template-form-description")}
                </div>
              )}
            </div>
            {fileload && (
              <div className="flex items-center gap-x-2">
                <div className="h-2 rounded-full w-[200px] md:w-[400px] bg-gray-200">
                  <div
                    className="h-2 rounded-full bg-blue-500"
                    style={{ width: `${percentage}%` }}
                  ></div>
                </div>
                <span className="text-base-content text-sm">{percentage}%</span>
              </div>
            )}
            {isDecrypting && (
              <div className="flex items-center gap-x-2">
                <span className="text-base-content text-sm">
                  {t("decrypting-pdf")}
                </span>
              </div>
            )}
            <div className="text-xs">
              <label className="block">
                {`${t("report-heading.File")} (pdf)`}
                <span className="text-red-500 text-[13px]">*</span>
              </label>
              {fileupload.length > 0 ? (
                <div className="flex gap-1 justify-center items-center">
                  <div className="flex justify-between items-center op-input op-input-bordered op-input-sm w-full h-full text-[13px]">
                    <div className="break-all cursor-default">
                      {t("files-selected")}: {selectedFiles.join(", ")}
                    </div>
                    <div
                      onClick={() => {
                        setFileUpload("");
                        setSelectedFiles([]);
                      }}
                      className="cursor-pointer ml-[10px] text-[20px] font-bold"
                    >
                      <i className="fa-light fa-xmark inline-flex h-7 w-7 items-center justify-center rounded-full hover:bg-red-100 text-red-500" />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex gap-1 justify-center items-center">
                  <input
                    type="file"
                    multiple
                    className="op-file-input op-file-input-bordered op-file-input-sm focus:outline-none hover:border-base-content w-full text-xs"
                    onChange={(e) => handleFileInput(e)}
                    ref={inputFileRef}
                    accept="application/pdf"
                    onInvalid={(e) =>
                      e.target.setCustomValidity(t("input-required"))
                    }
                    onInput={(e) => e.target.setCustomValidity("")}
                    required
                  />
                </div>
              )}
            </div>
            <div className="text-xs mt-2">
              <label className="block">
                {props.title === "New Template"
                  ? t("template-title")
                  : t("document-title")}
                <span className="text-red-500 text-[13px]">*</span>
              </label>
              <input
                name="Name"
                className="op-input op-input-bordered op-input-sm focus:outline-none hover:border-base-content w-full text-xs"
                value={formData.Name}
                onChange={(e) => handleStrInput(e)}
                onInvalid={(e) =>
                  e.target.setCustomValidity(t("input-required"))
                }
                onInput={(e) => e.target.setCustomValidity("")}
                required
              />
            </div>
            {!selectedProjectId && (
              <div className="text-xs mt-2">
                <label className="block">
                  Tipo de documento
                  <span className="text-red-500 text-[13px]">*</span>
                </label>
                <select
                  name="DocumentType"
                  className="op-select op-select-bordered op-select-sm focus:outline-none hover:border-base-content w-full text-xs"
                  value={formData.DocumentType || defaultDocType}
                  onChange={(e) => handleStrInput(e)}
                  required={!selectedProjectId}
                >
                  {activeDocTypes.length > 0 ? (
                    activeDocTypes.map((dt) => (
                      <option key={dt.name} value={dt.name}>
                        {dt.name} {dt.prefix ? `(${dt.prefix})` : ""}
                      </option>
                    ))
                  ) : (
                    <>
                      <option value="Contrato internacional">Contrato internacional</option>
                      <option value="Contrato de prestación de servicios">Contrato de prestación de servicios</option>
                      <option value="Acuerdo de confidencialidad (NDA)">Acuerdo de confidencialidad (NDA)</option>
                      <option value="Poder notarial / Carta poder">Poder notarial / Carta poder</option>
                      <option value="Acta de entrega y recepción">Acta de entrega y recepción</option>
                      <option value="Memorando / Resolución">Memorando / Resolución</option>
                      <option value="Otro">Otro</option>
                    </>
                  )}
                </select>
              </div>
            )}
            <div className="text-xs mt-2">
              <label className="block">{t("description")}</label>
              <input
                name="Description"
                className="op-input op-input-bordered op-input-sm focus:outline-none hover:border-base-content w-full text-xs"
                value={formData.Description}
                onChange={(e) => handleStrInput(e)}
                placeholder="Descripción del documento (Opcional)"
              />
            </div>
            {props.title !== "New Template" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mt-2 p-2.5 rounded-lg bg-base-200/50 border border-base-300">
                <div className="text-xs">
                  <label className="block font-medium mb-1">
                    <i className="fa-light fa-folder-tree mr-1 text-primary"></i>
                    Proyecto / Expediente (Opcional)
                  </label>
                  <select
                    className="op-select op-select-bordered op-select-sm focus:outline-none w-full text-xs"
                    value={selectedProjectId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedProjectId(val);
                      if (val) {
                        setFolder({ ObjectId: "", Name: "" });
                      }
                    }}
                  >
                    <option value="">-- Documento independiente (sin proyecto) --</option>
                    {projectsList.map((p) => (
                      <option key={p.objectId} value={p.objectId}>
                        {p.contractNumber ? `[${p.contractNumber}] ` : ""}
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                {selectedProjectId && (
                  <div className="text-xs">
                    <label className="block font-medium mb-1">
                      Categoría en el Expediente
                    </label>
                    <select
                      className="op-select op-select-bordered op-select-sm focus:outline-none w-full text-xs"
                      value={selectedDocCategory}
                      onChange={(e) => setSelectedDocCategory(e.target.value)}
                    >
                      {activeProjectCategories.length > 0 ? (
                        activeProjectCategories.map((cat) => (
                          <option key={cat.name} value={cat.name}>
                            {cat.name}
                          </option>
                        ))
                      ) : (
                        <>
                          <option value="Contrato Principal">Contrato Principal</option>
                          <option value="Anexo / Suplemento">Anexo / Suplemento</option>
                          <option value="Dictamen Jurídico">Dictamen Jurídico</option>
                          <option value="Aval Financiero">Aval Financiero</option>
                          <option value="Ficha de Cliente / Proveedor">Ficha de Cliente / Proveedor</option>
                          <option value="Otro Soporte">Otro Soporte</option>
                        </>
                      )}
                    </select>
                  </div>
                )}
              </div>
            )}
            {/* {props.title === "New Template" && (
              <div className="text-xs mt-2">
                <label className="block">{t("description")}</label>
                <input
                  name="Description"
                  className="op-input op-input-bordered op-input-sm focus:outline-none hover:border-base-content w-full text-xs"
                  value={formData.Description}
                  onChange={(e) => handleStrInput(e)}
                />
              </div>
            )} */}
            {props.signers && (
              <SignersInput
                label={t("signers")}
                onChange={handleSigners}
                isReset={isReset}
                zindex={50}
                isAddYourSelfCheckbox
                required
              />
            )}
            <div className="text-xs mt-2">
              <label className="block">
                {t("report-heading.Note")}
              </label>
              <input
                name="Note"
                className="op-input op-input-bordered op-input-sm focus:outline-none hover:border-base-content w-full text-xs"
                placeholder={
                  props.title === "Sign Yourself"
                    ? "Nota personal"
                    : "Por favor, revise y firme este documento"
                }
                value={formData.Note}
                onChange={(e) => handleStrInput(e)}
              />
            </div>
            {props.title === "Sign Yourself" ? (
              !selectedProjectId && (
                <SelectFolder
                  onSuccess={handleFolder}
                  folderCls={props.Cls}
                  isReset={isReset}
                />
              )
            ) : (
              <div className="flex flex-col md:flex-row w-full mt-4 md:mt-10 gap-3">
                <div className="card bg-base-100 rounded-box flex-grow-0 w-full p-3">
                  {!selectedProjectId && (
                    <SelectFolder
                      onSuccess={handleFolder}
                      folderCls={props.Cls}
                      isReset={isReset}
                    />
                  )}
                  {props.title === "New Template" && (
                    <>
                      <span className=" mb-2 font-[400] mt-3 block">
                        {t("form-title-1")}
                      </span>
                      <div className="text-xs mt-3">
                        <label className="block">
                          {t("send-in-order")}
                          <a
                            data-tooltip-id="sendInOrder-tooltip"
                            className="ml-1"
                          >
                            <sup>
                              <i className="fa-light fa-question rounded-full border-[#33bbff] text-[#33bbff] text-[13px] border-[1px] py-[1.5px] px-[4px]"></i>
                            </sup>
                          </a>
                          <Tooltip id="sendInOrder-tooltip" className="z-[999]">
                            <div className="max-w-[200px] md:max-w-[450px]">
                              <p className="font-bold">{t("send-in-order")}</p>
                              <p>{t("send-in-order-help.p1")}</p>
                              <div className="p-[5px]">
                                <ol className="list-disc">
                                  <li>
                                    <span className="font-bold">
                                      {t("yes")}:{" "}
                                    </span>
                                    <span>{t("send-in-order-help.p2")}</span>
                                  </li>
                                  <li>
                                    <span className="font-bold">
                                      {t("no")}:{" "}
                                    </span>
                                    <span>{t("send-in-order-help.p3")}</span>
                                  </li>
                                </ol>
                              </div>
                              <p>{t("send-in-order-help.p4")}</p>
                            </div>
                          </Tooltip>
                        </label>
                        <div className="flex flex-col md:flex-row md:gap-4">
                          <div className="flex items-center gap-2 ml-2 mb-1">
                            <input
                              type="radio"
                              value={"true"}
                              className="op-radio op-radio-xs"
                              name="SendinOrder"
                              checked={formData.SendinOrder === "true"}
                              onChange={handleStrInput}
                            />
                            <div className="text-center">{t("yes")}</div>
                          </div>
                          <div className="flex items-center gap-2 ml-2 mb-1">
                            <input
                              type="radio"
                              value={"false"}
                              name="SendinOrder"
                              className="op-radio op-radio-xs"
                              checked={formData.SendinOrder === "false"}
                              onChange={handleStrInput}
                            />
                            <div className="text-center">{t("no")}</div>
                          </div>
                        </div>
                        {/* Forzar orden comentado a solicitud: SendInOrder ya asegura el flujo secuencial */}
                        {/* {formData.SendinOrder === "true" && (
                          <div className="flex items-center gap-2 ml-2 mt-1 mb-1">
                            <input
                              type="checkbox"
                              className="op-checkbox op-checkbox-xs"
                              name="SendInOrderStrict"
                              checked={formData.SendInOrderStrict === "true"}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  SendInOrderStrict: e.target.checked
                                    ? "true"
                                    : "false"
                                })
                              }
                            />
                            <span title={t("strict-order-help")}>
                              {t("strict-order")}
                            </span>
                          </div>
                        )} */}
                      </div>
                    </>
                  )}
                  {/* Advance options rendered directly without toggle */}
                  {props.title === "New Template" &&
                    formData?.autoreminder === true && (
                      <div className="text-xs mt-2">
                        <label className="block">
                          {t("remind-once")}
                          <span className="text-red-500 text-[13px]">
                            *
                          </span>
                        </label>
                        <input
                          type="number"
                          value={formData.remindOnceInEvery}
                          name="remindOnceInEvery"
                          className="op-input op-input-bordered op-input-sm focus:outline-none hover:border-base-content w-full text-xs"
                          onChange={handleStrInput}
                          onInvalid={(e) => reminderCustomWarning(e)}
                          onInput={(e) => e.target.setCustomValidity("")}
                          min={1}
                          max={formData?.TimeToCompleteDays}
                          required
                        />
                      </div>
                    )}
                  {props.title !== "New Template" && (
                    <>
                      <span className=" mt-2 font-[400]">
                        {t("form-title-1")}
                      </span>
                      <div className="text-xs mt-3">
                        <label className="block">
                          {t("send-in-order")}
                          <a
                            data-tooltip-id="sendInOrder-tooltip"
                            className="ml-1"
                          >
                            <sup>
                              <i className="fa-light fa-question rounded-full border-[#33bbff] text-[#33bbff] text-[13px] border-[1px] py-[1.5px] px-[4px]"></i>
                            </sup>
                          </a>
                          <Tooltip
                            id="sendInOrder-tooltip"
                            className="z-[999]"
                          >
                            <div className="max-w-[200px] md:max-w-[450px]">
                              <p className="font-bold">
                                {t("send-in-order")}
                              </p>
                              <p>{t("send-in-order-help.p1")}</p>
                              <div className="p-[5px]">
                                <ol className="list-disc">
                                  <li>
                                    <span className="font-bold">
                                      {t("yes")}:{" "}
                                    </span>
                                    <span>
                                      {t("send-in-order-help.p2")}
                                    </span>
                                  </li>
                                  <li>
                                    <span className="font-bold">
                                      {t("no")}:{" "}
                                    </span>
                                    <span>
                                      {t("send-in-order-help.p3")}
                                    </span>
                                  </li>
                                </ol>
                              </div>
                              <p>{t("send-in-order-help.p4")}</p>
                            </div>
                          </Tooltip>
                        </label>
                        <div className="flex flex-col md:flex-row md:gap-4">
                          <div className="flex items-center gap-2 ml-2 mb-1">
                            <input
                              type="radio"
                              value={"true"}
                              className="op-radio op-radio-xs"
                              name="SendinOrder"
                              checked={formData.SendinOrder === "true"}
                              onChange={handleStrInput}
                            />
                            <div className="text-center">{t("yes")}</div>
                          </div>
                          <div className="flex items-center gap-2 ml-2 mb-1">
                            <input
                              type="radio"
                              value={"false"}
                              name="SendinOrder"
                              className="op-radio op-radio-xs"
                              checked={formData.SendinOrder === "false"}
                              onChange={handleStrInput}
                            />
                            <div className="text-center">{t("no")}</div>
                          </div>
                        </div>
                        {/* Forzar orden comentado a solicitud */}
                        {/* {formData.SendinOrder === "true" && (
                          <div className="flex items-center gap-2 ml-2 mt-1 mb-1">
                            <input
                              type="checkbox"
                              className="op-checkbox op-checkbox-xs"
                              name="SendInOrderStrict"
                              checked={
                                formData.SendInOrderStrict === "true"
                              }
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  SendInOrderStrict: e.target.checked
                                    ? "true"
                                    : "false"
                                })
                              }
                            />
                            <span title={t("strict-order-help")}>
                              {t("strict-order")}
                            </span>
                          </div>
                        )} */}
                      </div>
                    </>
                  )}
                  <div className="overflow-y-auto z-[40] transition-all">
                    {props.title !== "Sign yourself" && (
                      <div className="text-xs mt-2">
                        <label className="block">
                          {t("time-to-complete")}
                          <span className="text-red-500 text-[13px]">
                            *
                          </span>
                        </label>
                        <input
                          type="number"
                          name="TimeToCompleteDays"
                          className="op-input op-input-bordered op-input-sm focus:outline-none hover:border-base-content w-full text-xs"
                          value={formData.TimeToCompleteDays}
                          onChange={(e) => handleStrInput(e)}
                          onInvalid={(e) =>
                            e.target.setCustomValidity(t("input-required"))
                          }
                          onInput={(e) => e.target.setCustomValidity("")}
                          min={1}
                          required
                        />
                      </div>
                    )}
                  </div>
                  {formData?.autoreminder === true &&
                    props.title !== "New Template" && (
                      <div className="text-xs mt-2">
                        <label className="block">
                          {t("remind-once")}
                          <span className="text-red-500 text-[13px]">*</span>
                        </label>
                        <input
                          type="number"
                          value={formData.remindOnceInEvery}
                          name="remindOnceInEvery"
                          className="op-input op-input-bordered op-input-sm focus:outline-none hover:border-base-content w-full text-xs"
                          onChange={handleStrInput}
                          onInvalid={(e) => reminderCustomWarning(e)}
                          onInput={(e) => e.target.setCustomValidity("")}
                          min={1}
                          max={formData?.TimeToCompleteDays}
                          required
                        />
                      </div>
                    )}
                  {/* {props.cc && (
                    <SignersInput
                      label={t("Cc")}
                      initialData={cc}
                      onChange={handleCc}
                      isReset={isReset}
                      zindex={50}
                      helpText={t("cc-help")}
                      isCaptureAllData
                      isAddYourSelfCheckbox
                    />
                  )}
                  {props.bcc && (
                    <SignersInput
                      label={t("Bcc")}
                      initialData={bcc}
                      onChange={handleBcc}
                      isReset={isReset}
                      zindex={50}
                      helpText={t("bcc-help")}
                      isCaptureAllData
                      isAddYourSelfCheckbox
                    />
                  )} */}
                </div>
                {/* {isAdvanceOpt && (
                  <div
                    style={{
                      height: props.title === "New Template" ? "100px" : "280px"
                    }}
                    className="w-[1px] bg-gray-300 m-auto hidden md:inline-block"
                  ></div>
                )} */}
                {/* {isAdvanceOpt && (
                  <div className="card bg-base-100 rounded-box p-3 flex-grow-0 w-full">
                    {formData?.autoreminder === true &&
                      props.title !== "New Template" && (
                        <div className="text-xs mt-2">
                          <label className="block">
                            {t("remind-once")}
                            <span className="text-red-500 text-[13px]">*</span>
                          </label>
                          <input
                            type="number"
                            value={formData.remindOnceInEvery}
                            name="remindOnceInEvery"
                            className="op-input op-input-bordered op-input-sm focus:outline-none hover:border-base-content w-full text-xs"
                            onChange={handleStrInput}
                            onInvalid={(e) => reminderCustomWarning(e)}
                            onInput={(e) => e.target.setCustomValidity("")}
                            min={1}
                            max={formData?.TimeToCompleteDays}
                            required
                          />
                        </div>
                      )}
                    <span className="font-[400] mt-2">{t("form-title-2")}</span>
                    <div className="text-xs mt-3">
                      <label className="block">
                        {t("notify-on-signatures")}
                        <a data-tooltip-id="nos-tooltip" className="ml-1">
                          <sup>
                            <i className="fa-light fa-question rounded-full border-[#33bbff] text-[#33bbff] text-[13px] border-[1px] py-[1.5px] px-[4px]"></i>
                          </sup>
                        </a>
                        <Tooltip id="nos-tooltip" className="z-[999]">
                          <div className="max-w-[200px] md:max-w-[450px] text-[11px]">
                            <p className="font-bold">
                              {t("notify-on-signatures")}
                            </p>
                            <p>{t("notify-on-signatures-help.p1")}</p>
                            <p>{t("notify-on-signatures-help.note")}</p>
                          </div>
                        </Tooltip>
                      </label>
                      <div className="flex flex-col md:flex-row md:gap-4">
                        <div className={`flex items-center gap-2 ml-2 mb-1`}>
                          <input
                            className="mr-[2px] op-radio op-radio-xs"
                            type="radio"
                            onChange={() => handleNotifySignChange(true)}
                            checked={formData.NotifyOnSignatures === true}
                          />
                          <div className="text-center">{t("yes")}</div>
                        </div>
                        <div className={`flex items-center gap-2 ml-2 mb-1`}>
                          <input
                            className="mr-[2px] op-radio op-radio-xs"
                            type="radio"
                            onChange={() => handleNotifySignChange(false)}
                            checked={formData.NotifyOnSignatures === false}
                          />
                          <div className="text-center">{t("no")}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                )} */}
              </div>
            )}

            {/* {isAdvanceOpt && props.title !== "Sign Yourself" ? (
              <span
                onClick={() => setIsAdvanceOpt(!isAdvanceOpt)}
                className={`mt-2.5 op-link op-link-primary text-sm`}
              >
                {t("hide-advanced-options")}
              </span>
            ) : (
              props.title !== "Sign Yourself" && (
                <span
                  onClick={() => setIsAdvanceOpt(!isAdvanceOpt)}
                  className={`mt-2.5 op-link op-link-primary text-sm`}
                >
                  {t("advanced-options")}
                </span>
              )
            )} */}
            <div className="flex flex-wrap items-center mt-3 gap-2">
              <button
                className={`${
                  isSubmit || !fileupload ? "cursor-progress" : ""
                } op-btn op-btn-primary`}
                type="submit"
                disabled={isSubmit || !fileupload}
              >
                {t("next")}
              </button>
              {hasSecretary && props.title === "Request Signatures" && (
                <button
                  type="button"
                  className="op-btn bg-[#002b6b] hover:bg-[#001f4d] text-white gap-2 shadow-sm font-medium"
                  disabled={isSubmit || !fileupload}
                  onClick={(e) => handleSubmit(e, true)}
                >
                  <i className="fa-light fa-paper-plane-top"></i>
                  <span>Delegar a Secretaría ({secretaryName})</span>
                </button>
              )}
              <div
                className="op-btn op-btn-ghost text-base-content"
                onClick={() => handleCancel()}
              >
                {t("cancel")}
              </div>
            </div>
          </form>
        </>
      )}
    </div>
  );
};
export default Form;
