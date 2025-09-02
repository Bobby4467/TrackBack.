function openOverlay(id) {
  document.querySelectorAll(".overlay").forEach((overlay) => {
    if (overlay.id !== id && overlay.style.display === "flex") {
      overlay.style.opacity = "0";
      setTimeout(() => (overlay.style.display = "none"), 300);
    }
  });
  const overlay = document.getElementById(id);
  if (!overlay) return;
  overlay.style.display = "flex";
  setTimeout(() => (overlay.style.opacity = "1"), 0);
  document.querySelector(".main-content").classList.add("overlay-active");
  const form = overlay.querySelector("form");
  const first = overlay.querySelector("input, textarea, select");
  if (form) {
    form.style.display = "block";
    if (
      id === "lost-report-overlay" ||
      id === "found-report-overlay" ||
      id === "quick-dropoff-overlay"
    ) {
      const timeInputId =
        id === "lost-report-overlay"
          ? "lost-time"
          : id === "found-report-overlay"
          ? "found-time"
          : "dropoff-time";
      const timeInput = document.getElementById(timeInputId);
      if (timeInput) timeInput.setAttribute("max", getCurrentDateTimeLocal());
    }
  }
  if (first) first.focus();
}

function closeOverlay(id) {
  const overlay = document.getElementById(id);
  if (!overlay) return;
  overlay.style.opacity = "0";
  setTimeout(() => {
    overlay.style.display = "none";
    document.querySelector(".main-content").classList.remove("overlay-active");
  }, 300);
}

function getCurrentDateTimeLocal() {
  return new Date().toISOString().slice(0, 16);
}

window.addEventListener("load", () => {
  const supabase = window.supabase.createClient(
    "https://hdvdxicbichqwymujdqd.supabase.co",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhkdmR4aWNiaWNocXd5bXVqZHFkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDA3Nzk1MjksImV4cCI6MjA1NjM1NTUyOX0.agczTbEt4P949b1299_iD6JaPZvJG1-83ORC7GaUmPg",
    { auth: { persistSession: true } }
  );

  async function fetchItems() {
    const { data, error } = await supabase.from("items").select("*");
    if (error) {
      console.error("Fetch items failed:", error);
      showToast("Failed to load items.");
    }
    return data || [];
  }

  async function fetchTestimonials() {
    const { data, error } = await supabase.from("testimonials").select("*");
    if (error) {
      console.error("Fetch testimonials failed:", error);
      showToast("Failed to load testimonials.");
    }
    return data || [];
  }

  async function fetchUser() {
    const {
      data: { user: authUser },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !authUser) {
      console.error("No authenticated user:", userError);
      return null;
    }
    const { data, error } = await supabase
      .from("users")
      .select("*")
      .eq("id", authUser.id)
      .single();
    if (error) {
      console.warn("No user record found, creating one:", error);
      const { data: newUser, error: insertError } = await supabase
        .from("users")
        .insert([{ id: authUser.id, email: authUser.email }])
        .select()
        .single();
      if (insertError) {
        console.error("Failed to create user:", insertError);
        return { id: authUser.id, email: authUser.email };
      }
      return newUser;
    }
    return data || { id: authUser.id, email: authUser.email };
  }

  async function uploadImage(file, itemId) {
    if (file.size > 2 * 1024 * 1024) throw new Error("Image must be under 2MB");
    const bucketName = "item-images";
    const filePath = `${itemId}/${Date.now()}_${file.name}`;
    console.log(`Uploading to bucket: ${bucketName}, path: ${filePath}`);
    const { error } = await supabase.storage
      .from(bucketName)
      .upload(filePath, file, { cacheControl: "3600", upsert: false });
    if (error) {
      console.error("Upload error:", error);
      throw new Error(`Image upload failed: ${error.message}`);
    }
    const { data } = supabase.storage.from(bucketName).getPublicUrl(filePath);
    if (!data || !data.publicUrl) throw new Error("Failed to get public URL");
    console.log("Image uploaded, URL:", data.publicUrl);
    return data.publicUrl;
  }

  let items = [];
  let testimonials = [];
  let user = null;
  let categoryIndex = 0,
    reviewIndex = 0,
    dropoffIndex = 0;
  let isLoggedIn = false;

  function showToast(message, isSuccess = false) {
    const toast = document.createElement("div");
    toast.className = `toast ${isSuccess ? "success" : ""}`;
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => toast.classList.add("show"), 10);
    setTimeout(() => {
      toast.classList.remove("show");
      setTimeout(() => toast.remove(), 300);
    }, 3000);
  }

  const formatDateTime = (date) =>
    new Intl.DateTimeFormat("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(date));

  const updateCategoryCounts = () => {
    const counts = {};
    items
      .filter((i) => !i.is_dropped_off)
      .forEach((i) => (counts[i.category] = (counts[i.category] || 0) + 1));
    counts.all = items.filter((i) => !i.is_dropped_off).length;
    document
      .querySelectorAll(".category-count")
      .forEach(
        (s) =>
          (s.textContent =
            counts[s.parentElement.parentElement.dataset.category] || 0)
      );
  };

  const getCategoryItems = (cat = null) => {
    let fItems = items.filter((i) => !i.is_dropped_off);
    if (cat && cat !== "all") fItems = fItems.filter((i) => i.category === cat);
    const sort = document.getElementById("sortSelect")?.value || "";
    if (sort === "lost") return fItems.filter((i) => i.type === "lost");
    if (sort === "found") return fItems.filter((i) => i.type === "found");
    if (sort === "recent")
      return fItems.sort((a, b) => new Date(b.time) - new Date(a.time));
    if (sort === "name")
      return fItems.sort((a, b) => a.item.localeCompare(b.item));
    if (sort === "location")
      return fItems.sort((a, b) => a.location.localeCompare(b.location));
    return fItems;
  };

  const getDropoffItems = () => {
    let fItems = items.filter((i) => i.is_dropped_off);
    const sort = document.getElementById("dropoffSortSelect")?.value || "";
    if (sort === "recent")
      return fItems.sort((a, b) => new Date(b.time) - new Date(a.time));
    if (sort === "name")
      return fItems.sort((a, b) => a.item.localeCompare(b.item));
    if (sort === "location")
      return fItems.sort((a, b) => a.location.localeCompare(b.location));
    return fItems;
  };

  const renderCategoryItems = (cat, list = null) => {
    const disp = document.getElementById("category-items-display");
    const title = document.getElementById("category-display-title");
    const ul = document.getElementById("category-items-list");
    if (!disp || !title || !ul) return;
    list = list || getCategoryItems(cat);
    title.textContent = cat
      ? cat === "all"
        ? "All Items"
        : `${cat} Items`
      : "All Items";
    const isMob = window.innerWidth <= 480;
    const perPage = isMob ? 1 : 3;
    ul.innerHTML =
      list.length === 0
        ? "<p>No items yet.</p>"
        : list
            .slice(categoryIndex, categoryIndex + perPage)
            .map(
              (i) => `
                  <div class="item-entry glassmorphic${
                    i.is_dropped_off ? " dropped-off" : ""
                  }${i.user_id === user?.id ? " user-post" : ""}">
                    <div class="item-left">
                      <p><strong>Name:</strong> ${i.item}</p>
                      <p><strong>Type:</strong> ${
                        i.type === "lost" ? "Lost" : "Found"
                      }</p>
                      <p><strong>Posted By:</strong> ${
                        i.posted_by || "Anonymous"
                      }</p>
                      <p><strong>Location:</strong> ${i.location}</p>
                      ${
                        i.found_at
                          ? `<p><strong>Found At:</strong> ${i.found_at}</p>`
                          : ""
                      }
                      <p><strong>Time:</strong> ${formatDateTime(i.time)}</p>
                      <p><strong>Description:</strong> ${
                        i.description || "N/A"
                      }</p>
                      ${
                        i.is_dropped_off
                          ? `<p><strong>Status:</strong> <span class="status-available">Available for Pickup at ${i.location}</span></p>`
                          : ""
                      }
                    </div>
                    <div class="item-right">
                      <img src="${
                        i.image || "https://via.placeholder.com/150"
                      }" alt="${i.item}" class="item-image" data-index="${
                i.id
              }" loading="lazy" />
                      ${
                        i.user_id === user?.id
                          ? `<button class="glass-button manage-btn" data-type="${i.type}" data-index="${i.id}">Manage</button>`
                          : `<button class="glass-button claim-btn" data-type="${
                              i.type
                            }" data-index="${i.id}">${
                              i.type === "lost"
                                ? "I Found It"
                                : i.is_dropped_off
                                ? "Request Pickup"
                                : "Claim"
                            }</button>`
                      }
                    </div>
                  </div>
                `
            )
            .join("");
    setTimeout(
      () =>
        ul
          .querySelectorAll(".item-entry")
          .forEach(
            (i) => (i.style.animation = "slideIn 0.5s ease-in-out forwards")
          ),
      10
    );
    const prevBtn = document.getElementById("prev-btn-cat");
    const nextBtn = document.getElementById("next-btn-cat");
    if (prevBtn) prevBtn.disabled = categoryIndex === 0;
    if (nextBtn) nextBtn.disabled = categoryIndex >= list.length - perPage;
    disp.style.display = "block";
  };

  const renderDropoffItems = (list = null) => {
    const disp = document.getElementById("dropoff-items-display");
    const title = document.getElementById("dropoff-display-title");
    const ul = document.getElementById("dropoff-items-list");
    if (!disp || !title || !ul) return;
    list = list || getDropoffItems();
    title.textContent = "Dropped-Off Items";
    const isMob = window.innerWidth <= 480;
    const perPage = isMob ? 1 : 3;
    ul.innerHTML =
      list.length === 0
        ? "<p>No dropped-off items yet.</p>"
        : list
            .slice(dropoffIndex, dropoffIndex + perPage)
            .map(
              (i) => `
                  <div class="item-entry glassmorphic dropped-off${
                    i.user_id === user?.id ? " user-post" : ""
                  }">
                    <div class="item-left">
                      <p><strong>Name:</strong> ${i.item}</p>
                      <p><strong>Type:</strong> Found</p>
                      <p><strong>Posted By:</strong> ${
                        i.posted_by || "Anonymous"
                      }</p>
                      <p><strong>Drop-Off Location:</strong> ${i.location}</p>
                      <p><strong>Found At:</strong> ${i.found_at}</p>
                      <p><strong>Time:</strong> ${formatDateTime(i.time)}</p>
                      <p><strong>Description:</strong> ${
                        i.description || "N/A"
                      }</p>
                      <p><strong>Status:</strong> <span class="status-available">Available for Pickup at ${
                        i.location
                      }</span></p>
                    </div>
                    <div class="item-right">
                      <img src="${
                        i.image || "https://via.placeholder.com/150"
                      }" alt="${i.item}" class="item-image" data-index="${
                i.id
              }" loading="lazy" />
                      ${
                        i.user_id === user?.id
                          ? `<button class="glass-button manage-btn" data-type="${i.type}" data-index="${i.id}">Manage</button>`
                          : `<button class="glass-button claim-btn" data-type="${i.type}" data-index="${i.id}">Request Pickup</button>`
                      }
                    </div>
                  </div>
                `
            )
            .join("");
    setTimeout(
      () =>
        ul
          .querySelectorAll(".item-entry")
          .forEach(
            (i) => (i.style.animation = "slideIn 0.5s ease-in-out forwards")
          ),
      10
    );
    const prevBtn = document.getElementById("prev-btn-dropoff");
    const nextBtn = document.getElementById("next-btn-dropoff");
    if (prevBtn) prevBtn.disabled = dropoffIndex === 0;
    if (nextBtn) nextBtn.disabled = dropoffIndex >= list.length - perPage;
    disp.style.display = "block";
  };

  const renderTestimonials = () => {
    const inner = document.getElementById("review-carousel-inner");
    const dots = document.getElementById("review-carousel-dots");
    if (!inner || !dots) return;
    inner.innerHTML =
      testimonials.length === 0
        ? "<p>No reviews yet.</p>"
        : `
              <div class="retrieval-item">
                <img src="${
                  testimonials[reviewIndex].image ||
                  "https://via.placeholder.com/300"
                }" alt="${
            testimonials[reviewIndex].posted_by
          }" loading="lazy" />
                <p>"${testimonials[reviewIndex].quote}"</p>
                <p>- ${testimonials[reviewIndex].posted_by} (${
            testimonials[reviewIndex].item
          })</p>
                <p>Time: ${formatDateTime(testimonials[reviewIndex].time)}</p>
              </div>`;
    dots.innerHTML = testimonials
      .map(
        (_, i) =>
          `<span class="dot ${
            i === reviewIndex ? "active" : ""
          }" data-index="${i}"></span>`
      )
      .join("");
    const prevBtn = document.getElementById("prev-btn");
    const nextBtn = document.getElementById("next-btn");
    if (prevBtn) prevBtn.disabled = reviewIndex === 0;
    if (nextBtn) nextBtn.disabled = reviewIndex === testimonials.length - 1;
    setTimeout(() => {
      const item = inner.querySelector(".retrieval-item");
      if (item) item.style.animation = "fadeSlideIn 0.5s ease forwards";
    }, 10);
  };

  const refreshUI = async () => {
    const loadingOverlay = document.getElementById("loading-overlay");
    if (loadingOverlay) loadingOverlay.classList.add("active");
    try {
      items = await fetchItems();
      testimonials = await fetchTestimonials();
      renderCategoryItems(null);
      renderDropoffItems();
      updateCategoryCounts();
      renderTestimonials();
    } catch (error) {
      console.error("Refresh UI failed:", error);
      showToast("Failed to load data.");
    } finally {
      if (loadingOverlay) loadingOverlay.classList.remove("active");
    }
  };

  const initializeApp = async () => {
    try {
      user = await fetchUser();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      isLoggedIn = !!session && !localStorage.getItem("isResettingPassword");

      const signin = document.getElementById("signin-link");
      const dash = document.getElementById("dashboard-link");
      const signout = document.getElementById("signout-link");
      const updateNav = () => {
        if (isLoggedIn && user) {
          if (signin) signin.style.display = "none";
          if (dash) dash.style.display = "list-item";
          if (signout) signout.style.display = "list-item";
        } else {
          if (signin) signin.style.display = "list-item";
          if (dash) dash.style.display = "none";
          if (signout) signout.style.display = "none";
        }
      };
      updateNav();

      const signoutBtn = document.getElementById("signout-btn");
      if (signoutBtn) {
        signoutBtn.addEventListener("click", async (e) => {
          e.preventDefault();
          await supabase.auth.signOut();
          user = null;
          isLoggedIn = false;
          window.location.href = "/SignIn.html";
          showToast("Signed out successfully!", true);
        });
      }

      await refreshUI();
      openOverlay("welcome-overlay");

      const video = document.getElementById("welcome-video");
      if (video) {
        video.addEventListener("ended", () => {
          video.classList.add("fade");
          setTimeout(() => {
            video.currentTime = 0;
            video.classList.remove("fade");
            video.play();
          }, 500);
        });
      }

      const navToggle = document.getElementById("navbar-toggle");
      const navMenu = document.getElementById("nav-menu");
      if (navToggle && navMenu) {
        navToggle.addEventListener("click", () => {
          const expanded = navMenu.classList.toggle("active");
          navToggle.textContent = expanded ? "✕" : "☰";
          navToggle.setAttribute("aria-expanded", expanded);
        });
      }

      const triggers = {
        "report-lost-link": "lost-report-overlay",
        "report-found-link": "found-report-overlay",
        "report-lost-btn": "lost-report-overlay",
        "report-found-btn": "found-report-overlay",
        "submit-testimonial-btn": "testimonial-overlay",
        "get-started-btn": "welcome-overlay",
        "about-link": "about-overlay",
        "quick-dropoff-link": "quick-dropoff-overlay",
        "quick-dropoff-btn": "quick-dropoff-overlay",
      };
      Object.entries(triggers).forEach(([id, overlay]) => {
        const el = document.getElementById(id);
        if (el) {
          el.addEventListener("click", (e) => {
            e.preventDefault();
            if (
              !isLoggedIn &&
              overlay !== "welcome-overlay" &&
              overlay !== "about-overlay"
            ) {
              openOverlay("signin-required-overlay");
            } else {
              openOverlay(overlay);
            }
          });
        }
      });

      document.querySelectorAll(".nav-link").forEach((link) => {
        link.addEventListener("click", (e) => {
          const href = link.getAttribute("href");
          if (href.startsWith("#")) {
            e.preventDefault();
            const target = document.getElementById(href.substring(1));
            if (target) target.scrollIntoView({ behavior: "smooth" });
          }
        });
      });

      document.querySelectorAll("input[type='file']").forEach((input) => {
        input.addEventListener("change", (e) => {
          const display = e.target.nextElementSibling.nextElementSibling;
          if (display) {
            display.textContent = e.target.files.length
              ? e.target.files[0].name
              : "No file chosen";
          }
        });
      });

      document.querySelectorAll("textarea[maxlength]").forEach((textarea) => {
        const counter = textarea.nextElementSibling;
        if (counter?.classList.contains("char-count")) {
          textarea.addEventListener("input", () => {
            const max = textarea.getAttribute("maxlength");
            counter.textContent = `${textarea.value.length}/${max}`;
          });
        }
      });

      const prevCatBtn = document.getElementById("prev-btn-cat");
      const nextCatBtn = document.getElementById("next-btn-cat");
      if (prevCatBtn)
        prevCatBtn.addEventListener("click", () => {
          if (categoryIndex > 0) {
            categoryIndex--;
            renderCategoryItems(null);
          }
        });
      if (nextCatBtn)
        nextCatBtn.addEventListener("click", () => {
          const list = getCategoryItems();
          if (
            categoryIndex <
            list.length - (window.innerWidth <= 480 ? 1 : 3)
          ) {
            categoryIndex++;
            renderCategoryItems(null, list);
          }
        });

      const prevDropoffBtn = document.getElementById("prev-btn-dropoff");
      const nextDropoffBtn = document.getElementById("next-btn-dropoff");
      if (prevDropoffBtn)
        prevDropoffBtn.addEventListener("click", () => {
          if (dropoffIndex > 0) {
            dropoffIndex--;
            renderDropoffItems();
          }
        });
      if (nextDropoffBtn)
        nextDropoffBtn.addEventListener("click", () => {
          const list = getDropoffItems();
          if (dropoffIndex < list.length - (window.innerWidth <= 480 ? 1 : 3)) {
            dropoffIndex++;
            renderDropoffItems(list);
          }
        });

      document.querySelectorAll(".category-item").forEach((item) => {
        item.addEventListener("click", () => {
          const category = item.getAttribute("data-category");
          document
            .querySelectorAll(".category-item")
            .forEach((i) => i.classList.remove("selected"));
          item.classList.add("selected");
          categoryIndex = 0;
          renderCategoryItems(category);
        });
      });

      const sortSelect = document.getElementById("sortSelect");
      if (sortSelect)
        sortSelect.addEventListener("change", () => {
          categoryIndex = 0;
          renderCategoryItems(null);
        });

      const searchInput = document.getElementById("searchInput");
      if (searchInput)
        searchInput.addEventListener("input", (e) => {
          const term = e.target.value.toLowerCase();
          document
            .querySelectorAll(".category-item")
            .forEach(
              (item) =>
                (item.style.display = item
                  .getAttribute("data-category")
                  .toLowerCase()
                  .includes(term)
                  ? "flex"
                  : "none")
            );
        });

      const dropoffSortSelect = document.getElementById("dropoffSortSelect");
      if (dropoffSortSelect)
        dropoffSortSelect.addEventListener("change", () => {
          dropoffIndex = 0;
          renderDropoffItems();
        });

      const forms = [
        {
          id: "lost-report-form",
          type: "lost",
          overlay: "lost-report-overlay",
          fileNameId: "lost-report-file-name",
        },
        {
          id: "found-report-form",
          type: "found",
          overlay: "found-report-overlay",
          fileNameId: "found-report-file-name",
        },
        {
          id: "quick-dropoff-form",
          type: "drop-off",
          overlay: "quick-dropoff-overlay",
          fileNameId: "quick-dropoff-file-name",
        },
        {
          id: "testimonial-form",
          type: "testimonial",
          overlay: "testimonial-overlay",
          fileNameId: "testimonial-file-name",
        },
      ];
      forms.forEach(({ id, type, overlay, fileNameId }) => {
        const form = document.getElementById(id);
        if (form) {
          form.addEventListener("submit", async (e) => {
            e.preventDefault();
            if (!isLoggedIn || !user)
              return openOverlay("signin-required-overlay");
            const btn = form.querySelector('button[type="submit"]');
            if (btn) {
              btn.classList.add("loading");
              btn.disabled = true;
            }

            try {
              const data = new FormData(e.target);

              if (type === "testimonial") {
                const testimonial = {
                  posted_by: data.get("posted_by"),
                  item: data.get("item"),
                  quote: data.get("quote"),
                  mobile: data.get("mobile"),
                  user_id: user.id,
                  time: formatDateTime(new Date()),
                };

                console.log("Inserting into testimonials:", testimonial);
                const { data: insertedTestimonial, error: insertError } =
                  await supabase
                    .from("testimonials")
                    .insert([testimonial])
                    .select()
                    .single();
                if (insertError) throw insertError;

                const imageFile = data.get("image");
                if (imageFile && imageFile.size > 0) {
                  const imageUrl = await uploadImage(
                    imageFile,
                    insertedTestimonial.id
                  );
                  console.log("Updating testimonials with image:", imageUrl);
                  const { error: updateError } = await supabase
                    .from("testimonials")
                    .update({ image: imageUrl })
                    .eq("id", insertedTestimonial.id);
                  if (updateError) throw updateError;
                }

                await refreshUI();
                const msg = `Testimonial submitted successfully by ${testimonial.posted_by}!`;
                closeOverlay(overlay);
                setTimeout(
                  () => showSuccessMessage(msg, type, insertedTestimonial.id),
                  300
                );
                showToast("Submission successful!", true);
              } else {
                let item = {
                  posted_by: data.get("posted_by"),
                  item: data.get("item"),
                  location: data.get("location"),
                  category: data.get("category"),
                  time: formatDateTime(new Date(data.get("time"))),
                  description: data.get("description") || "",
                  verification_detail: data.get("verificationDetail"),
                  mobile: data.get("mobile"),
                  user_id: user.id,
                  type: type === "drop-off" ? "found" : type,
                  is_dropped_off: id === "quick-dropoff-form",
                };

                if (id === "quick-dropoff-form") {
                  item.found_at = data.get("foundAt");
                  item.location = data.get("dropoffLocation");
                  item.category = "Misc";
                  item.verification_detail = `Dropped off at ${data.get(
                    "dropoffLocation"
                  )}`;
                }

                console.log("Inserting into items:", item);
                const { data: insertedItem, error: insertError } =
                  await supabase.from("items").insert([item]).select().single();
                if (insertError) throw insertError;

                const imageFile = data.get("image");
                if (imageFile && imageFile.size > 0) {
                  const imageUrl = await uploadImage(
                    imageFile,
                    insertedItem.id
                  );
                  console.log("Updating items with image:", imageUrl);
                  const { error: updateError } = await supabase
                    .from("items")
                    .update({ image: imageUrl })
                    .eq("id", insertedItem.id);
                  if (updateError) throw updateError;
                }

                if (["lost", "found"].includes(type)) {
                  const match = items.find(
                    (i) =>
                      i.item.toLowerCase() === item.item.toLowerCase() &&
                      i.category === item.category &&
                      i.location === item.location &&
                      i.type === (type === "lost" ? "found" : "lost")
                  );
                  if (match) {
                    const confirmMsg = `A similar item "${match.item}" was ${
                      match.type === "lost" ? "lost" : "found"
                    } at "${match.location}" on "${formatDateTime(
                      match.time
                    )}" by "${match.posted_by}".\nDescription: "${
                      match.description
                    }"\nIs this the same item?`;
                    if (confirm(confirmMsg)) {
                      closeOverlay(overlay);
                      openClaimOverlay(
                        type === "lost" ? "found" : "lost",
                        match.id
                      );
                      if (btn) {
                        btn.classList.remove("loading");
                        btn.disabled = false;
                      }
                      return;
                    }
                  }
                }

                await refreshUI();
                const msg = `${
                  type === "lost"
                    ? "Lost"
                    : type === "drop-off"
                    ? "Dropped off"
                    : "Found"
                } item "${item.item}" reported successfully by ${
                  item.posted_by
                }!`;
                closeOverlay(overlay);
                setTimeout(
                  () => showSuccessMessage(msg, type, insertedItem.id),
                  300
                );
                showToast("Submission successful!", true);
              }
            } catch (err) {
              console.error("Submission failed:", err.message, err);
              showToast(`Error: ${err.message}`);
            } finally {
              e.target.reset();
              document.getElementById(fileNameId).textContent =
                "No file chosen";
              if (btn) {
                btn.classList.remove("loading");
                btn.disabled = false;
              }
            }
          });
        }
      });

      document
        .querySelectorAll('input[type="tel"]')
        .forEach((input) =>
          input.addEventListener("input", () =>
            input.setCustomValidity(
              /^\+?[1-9]\d{9,11}$/.test(input.value) && input.value.length <= 12
                ? ""
                : "Mobile number must be 10-12 digits (optional +)"
            )
          )
        );

      const prevBtn = document.getElementById("prev-btn");
      const nextBtn = document.getElementById("next-btn");
      if (prevBtn)
        prevBtn.addEventListener("click", () => {
          if (reviewIndex > 0) {
            reviewIndex--;
            renderTestimonials();
          }
        });
      if (nextBtn)
        nextBtn.addEventListener("click", () => {
          if (reviewIndex < testimonials.length - 1) {
            reviewIndex++;
            renderTestimonials();
          }
        });

      document.addEventListener("click", (e) => {
        const t = e.target;
        if (t.classList.contains("claim-btn")) {
          if (!isLoggedIn || !user)
            return openOverlay("signin-required-overlay");
          openClaimOverlay(
            t.getAttribute("data-type"),
            t.getAttribute("data-index")
          );
        } else if (t.classList.contains("item-image")) {
          openImageOverlay(t.dataset.index);
        } else if (t.classList.contains("dot")) {
          reviewIndex = parseInt(t.dataset.index);
          renderTestimonials();
        } else if (t.classList.contains("manage-btn")) {
          managePost(t.dataset.type, parseInt(t.dataset.index));
        } else if (t.classList.contains("continue-btn")) {
          closeOverlay("success-overlay");
        }
      });

      document
        .getElementById("claim-form")
        ?.addEventListener("submit", async (e) => {
          e.preventDefault();
          if (!isLoggedIn || !user)
            return openOverlay("signin-required-overlay");
          const btn = e.target.querySelector('button[type="submit"]');
          if (btn) {
            btn.classList.add("loading");
            btn.disabled = true;
          }

          try {
            const data = new FormData(e.target);
            const idx = parseInt(data.get("itemIndex"));
            const action = data.get("action");
            const item = items.find((i) => i.id === idx);
            const claim = {
              item_id: idx,
              claimant_id: user.id,
              claimant_name: user.name || data.get("name"),

              owner_id: item.user_id,
              message: data.get("message"),
              status: "pending",
              timestamp: new Date().toISOString(),
            };
            const { error } = await supabase.from("claims").insert([claim]);
            if (error) throw error;

            const msg =
              action === "found"
                ? `Reported found: ${
                    item.item
                  }.<br>Verification Answer: "${data.get(
                    "verificationAnswer"
                  )}"<br>Original Detail: "${
                    item.verification_detail
                  }"<br>Submitted by: ${data.get("name")}`
                : item.is_dropped_off
                ? `Pickup request for: ${
                    item.item
                  }.<br>Verification Answer: "${data.get(
                    "verificationAnswer"
                  )}"<br>Original Detail: "${
                    item.verification_detail
                  }"<br>Submitted by: ${data.get("name")}`
                : `Claim for: ${item.item}.<br>Verification Answer: "${data.get(
                    "verificationAnswer"
                  )}"<br>Original Detail: "${
                    item.verification_detail
                  }"<br>Submitted by: ${data.get("name")}`;
            closeOverlay("claim-overlay");
            setTimeout(() => showSuccessMessage(msg, "claim", idx), 300);
            showToast("Claim submitted successfully!", true);
          } catch (err) {
            console.error("Claim submission failed:", err);
            showToast("Failed to submit claim.");
          } finally {
            e.target.reset();
            document.getElementById("claim-file-name").textContent =
              "No file chosen";
            if (btn) {
              btn.classList.remove("loading");
              btn.disabled = false;
            }
          }
        });

      const openImageOverlay = (idx) => {
        const item = items.find((i) => i.id === parseInt(idx));
        const overlay = document.getElementById("image-overlay");
        const img = document.getElementById("enlarged-image");
        const details = document.getElementById("image-details");
        if (!overlay || !img || !details || !item) return;
        img.src = item.image || "https://via.placeholder.com/300";
        details.innerHTML = `
                  <p><strong>Name:</strong> ${item.item}</p>
                  <p><strong>Type:</strong> ${
                    item.type === "lost" ? "Lost" : "Found"
                  }</p>
                  <p><strong>Posted By:</strong> ${
                    item.posted_by || "Anonymous"
                  }</p>
                  <p><strong>Location:</strong> ${item.location}</p>
                  ${
                    item.found_at
                      ? `<p><strong>Found At:</strong> ${item.found_at}</p>`
                      : ""
                  }
                  <p><strong>Time:</strong> ${formatDateTime(item.time)}</p>
                  <p><strong>Description:</strong> ${
                    item.description || "N/A"
                  }</p>
                  ${
                    item.is_dropped_off
                      ? `<p><strong>Status:</strong> <span class="status-available">Available for Pickup at ${item.location}</span></p>`
                      : ""
                  }`;
        openOverlay("image-overlay");
      };

      const showSuccessMessage = (msg, type, idx) => {
        if (!isLoggedIn || !user) return;
        const overlay = document.getElementById("success-overlay");
        const msgEl = overlay.querySelector(".success-message");
        if (!overlay || !msgEl) return;
        msgEl.innerHTML = `
                  <h2>${
                    type === "testimonial"
                      ? "Review Submitted!"
                      : "Post Submitted!"
                  }</h2>
                  <p>${msg}</p>
                  <button class="glass-button manage-btn" data-type="${type}" data-index="${idx}">Manage ${
          type === "testimonial" ? "Review" : "Post"
        }</button>
                  <button class="glass-button continue-btn">Continue</button>`;
        openOverlay("success-overlay");
        setTimeout(() => closeOverlay("success-overlay"), 3000);
      };

      const managePost = (type, idx) => {
        if (!isLoggedIn || !user) return openOverlay("signin-required-overlay");
        closeOverlay("success-overlay");
        window.location.href = "/Dashboard.html";
      };

      const openClaimOverlay = (type, idx) => {
        const title = document.getElementById("claim-overlay-title");
        const idxInput = document.getElementById("claim-item-index");
        const actionInput = document.getElementById("claim-action");
        const btn = document.getElementById("claim-submit-btn");
        const item = items.find((i) => i.id === parseInt(idx));
        if (!title || !idxInput || !actionInput || !btn || !item) return;
        idxInput.value = idx;
        if (type === "lost") {
          title.textContent = "Report Found";
          actionInput.value = "found";
          btn.textContent = "Submit Report";
        } else {
          title.textContent = item.is_dropped_off
            ? "Request Pickup"
            : "Claim Item";
          actionInput.value = "claim";
          btn.textContent = item.is_dropped_off
            ? "Submit Request"
            : "Submit Claim";
        }
        openOverlay("claim-overlay");
      };
    } catch (err) {
      console.error("Initialization failed:", err);
      showToast("Page load failed. Please try again.");
    }
  };

  initializeApp();
});
