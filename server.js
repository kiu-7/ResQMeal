const admin = require("firebase-admin");
const { cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const serviceAccount = require("./serviceAccountKey.json");

admin.initializeApp({
  credential: cert(serviceAccount)
});

const db = getFirestore();
console.log("✅ Firebase connected successfully");

const bp = require("body-parser");
const ph = require("password-hash");
const uniqId = require("uniqid");
const session = require("express-session");
const express = require("express");
const path = require("path");

const app = express();

app.set("view engine", "ejs");
app.set("views", __dirname);

app.use(bp.urlencoded({ extended: true }));
app.use(bp.json());
app.use(
  session({
    secret: "food donation app",
    resave: true,
    saveUninitialized: true,
  })
);

//GET ROUTES 

app.get("/", (req, res) => res.render("intro"));
app.get("/signup", (req, res) => res.render("reg_home"));
app.get("/orgRegister", (req, res) => res.render("org_register", { sucState: false, errState: false }));
app.get("/donRegister", (req, res) => res.render("don_register", { sucState: false, errState: false }));
app.get("/orglogin", (req, res) => res.render("org_login", { errState: false }));
app.get("/donlogin", (req, res) => res.render("don_login", { errState: false }));

//HOME ROUTES

// Donor Home
app.get("/don_home", async (req, res) => {
  if (!req.session.userEmail) return res.redirect("/donlogin");
  try {
    const donSnapshot = await db.collection("Donors")
      .where("email", "==", req.session.userEmail)
      .limit(1)
      .get();
    if (donSnapshot.empty) return res.status(404).send("Donor not found");

    const userData = donSnapshot.docs[0].data();
    res.render("don_home", { name: userData.Donor_name });
  } catch (err) {
    console.error("Error in /don_home:", err);
    res.status(500).send("Internal Server Error");
  }
});

// Organization Home
app.get("/org_home", async (req, res) => {
  if (!req.session.orgEmail) return res.redirect("/orglogin");
  try {
    const orgSnapshot = await db.collection("Organizations")
      .where("email", "==", req.session.orgEmail)
      .limit(1)
      .get();
    if (orgSnapshot.empty) return res.status(404).send("Organization not found");

    const userData = orgSnapshot.docs[0].data();
    const orgHisPending = await orgSnapshot.docs[0].ref
      .collection("Donation_History")
      .where("Status", "==", "Pending")
      .get();

    // In your /org_home route, make sure it includes:
const org_his_data = orgHisPending.docs.map(doc => {
  const data = doc.data();
  return {
    id: doc.id,
    OrderId: data.OrderId,
    Donation: data.Donation,
    ItemName: data.ItemName || data.Item || "Not specified",
    Quantity: data.Quantity || "Not specified",
    DonorName: data.DonorName || "Not available",
    DonorEmail: data.DonorEmail || "Not available",
    DonorAddress: data.DonorAddress || "Address not available",
    Status: data.Status,
    Date: data.Date,
    Collection_Time: data.Collection_Time || "Not specified"
  };
});

    res.render("org_home", { 
      name: userData.organization_name, 
      dataArr: { org_his_data } 
    });
  } catch (err) {
    console.error("Error in /org_home:", err);
    res.status(500).send("Internal Server Error");
  }
});

//PROFILE ROUTES

// Donor Profile
app.get("/don_profile", async (req, res) => {
  if (!req.session.userEmail) return res.redirect("/donlogin");
  try {
    const donSnapshot = await db.collection("Donors")
      .where("email", "==", req.session.userEmail)
      .limit(1)
      .get();
    if (donSnapshot.empty) return res.status(404).send("Donor not found");

    const don_data = donSnapshot.docs[0].data();
    const donHisSnapshot = await donSnapshot.docs[0].ref.collection("Donation_History").get();
    const no_donations = donHisSnapshot.size;

    res.render("don_profile", { don_data, no_donations });
  } catch (err) {
    console.error("Error in /don_profile:", err);
    res.status(500).send("Internal Server Error");
  }
});

// Organization Profile
app.get("/org_profile", async (req, res) => {
  if (!req.session.orgEmail) return res.redirect("/orglogin");
  try {
    const orgSnapshot = await db.collection("Organizations")
      .where("email", "==", req.session.orgEmail)
      .limit(1)
      .get();
    if (orgSnapshot.empty) return res.status(404).send("Organization not found");

    const org_data = orgSnapshot.docs[0].data();
    const orgHisSnapshot = await orgSnapshot.docs[0].ref.collection("Donation_History").get();
    const no_donations = orgHisSnapshot.size;

    // Get pending donations for display
    const orgHisPending = await orgSnapshot.docs[0].ref
      .collection("Donation_History")
      .where("Status", "in", ["Pending", "Accepted"])
      .get();

    const org_his_data = orgHisPending.empty ? [] : orgHisPending.docs.map(doc => doc.data());

    res.render("org_profile", { 
      org_data, 
      no_donations,
      dataArr: { org_his_data }
    });
  } catch (err) {
    console.error("Error in /org_profile:", err);
    res.status(500).send("Internal Server Error");
  }
});


//EXISTING DONATION RECORDS
app.get("/fix_org_donation_data", async (req, res) => {
  try {
    const orgSnapshot = await db.collection("Organizations").get();
    let fixedCount = 0;

    for (const orgDoc of orgSnapshot.docs) {
      const donationsSnapshot = await orgDoc.ref.collection("Donation_History").get();
      
      for (const donationDoc of donationsSnapshot.docs) {
        const donationData = donationDoc.data();
        
        if (!donationData.DonorName && donationData.DonorEmail) {
          const donorSnapshot = await db.collection("Donors")
            .where("email", "==", donationData.DonorEmail)
            .limit(1)
            .get();
          
          if (!donorSnapshot.empty) {
            const donorData = donorSnapshot.docs[0].data();
            const updateData = {
              DonorName: donorData.DonorName || "Not available",
              DonorAddress: `${donorData.street || ''}, ${donorData.city || ''}, ${donorData.dist || ''}, ${donorData.state || ''} - ${donorData.pincode || ''}`.replace(/, ,/g, ',').replace(/^, |, $/g, '').trim()
            };
            
            if (updateData.DonorAddress === " - " || updateData.DonorAddress === ",") {
              updateData.DonorAddress = "Address not available";
            }
            
            await donationDoc.ref.update(updateData);
            fixedCount++;
            console.log(`✅ Fixed donor data for ${donationData.DonorEmail}`);
          }
        }
      }
    }

    res.send(`
      <h1>Donation Data Fix Complete</h1>
      <p>Fixed ${fixedCount} donation records with donor information</p>
      <p><a href="/org_home">Go to Organization Home</a> to see the changes</p>
    `);
  } catch (err) {
    console.error("Error fixing donation data:", err);
    res.status(500).send(`
      <h1>Error Fixing Donation Data</h1>
      <p>${err.message}</p>
    `);
  }
});

//INLINE PROFILE UPDATE ROUTES

// Donor inline profile update
app.post("/don_edit_profile_submit", async (req, res) => {
  if (!req.session.userEmail) {
    return res.status(401).json({ success: false, message: "Not logged in" });
  }

  try {
    const { field, value } = req.body;
    
    if (!field || !value) {
      return res.status(400).json({ success: false, message: "Field and value are required" });
    }

    const donSnapshot = await db.collection("Donors")
      .where("email", "==", req.session.userEmail)
      .limit(1)
      .get();

    if (donSnapshot.empty) {
      return res.status(404).json({ success: false, message: "Donor not found" });
    }

    const donDoc = donSnapshot.docs[0];
    const updateData = {};
    updateData[field] = value;
    
    await donDoc.ref.update(updateData);
    
    res.json({ success: true, message: "Profile updated successfully" });
  } catch (err) {
    console.error("Error in /don_edit_profile_submit:", err);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// Organization inline profile update
app.post("/org_edit_profile_submit", async (req, res) => {
  if (!req.session.orgEmail) {
    return res.status(401).json({ success: false, message: "Not logged in" });
  }

  try {
    const { field, value } = req.body;
    
    if (!field || !value) {
      return res.status(400).json({ success: false, message: "Field and value are required" });
    }

    const orgSnapshot = await db.collection("Organizations")
      .where("email", "==", req.session.orgEmail)
      .limit(1)
      .get();

    if (orgSnapshot.empty) {
      return res.status(404).json({ success: false, message: "Organization not found" });
    }

    const orgDoc = orgSnapshot.docs[0];
    const updateData = {};
    updateData[field] = value;
    
    await orgDoc.ref.update(updateData);
    
    res.json({ success: true, message: "Profile updated successfully" });
  } catch (err) {
    console.error("Error in /org_edit_profile_submit:", err);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// WISH LIST ROUTES

// Get organization wish list
app.get("/get_wishlist", async (req, res) => {
  try {
    const orgSnapshot = await db.collection("Organizations").get();
    const wishlists = orgSnapshot.docs.map(doc => {
      const data = doc.data();
      return {
        orgId: doc.id,
        orgName: data.organization_name,
        wishlist: data.wishlist || [],
        contact: data.ph_no,
        address: `${data.street}, ${data.city}`
      };
    }).filter(org => org.wishlist && org.wishlist.length > 0);
    
    res.json(wishlists);
  } catch (err) {
    console.error("Error in /get_wishlist:", err);
    res.json([]);
  }
});

// Update organization wish list
app.post("/update_wishlist", async (req, res) => {
  if (!req.session.orgEmail) {
    return res.status(401).json({ success: false, message: "Not logged in" });
  }

  try {
    const { wishlist } = req.body;
    
    const orgSnapshot = await db.collection("Organizations")
      .where("email", "==", req.session.orgEmail)
      .limit(1)
      .get();

    if (orgSnapshot.empty) {
      return res.status(404).json({ success: false, message: "Organization not found" });
    }

    const orgDoc = orgSnapshot.docs[0];
    
    // Validate wishlist
    const validatedWishlist = (wishlist || []).slice(0, 5).map(item => ({
      item: item.item || "",
      quantity: item.quantity || "",
      priority: item.priority || "medium",
      urgency: item.urgency || "ongoing"
    })).filter(item => item.item.trim() !== "" && item.quantity.trim() !== "");

    await orgDoc.ref.update({
      wishlist: validatedWishlist,
      wishlist_updated: new Date().toISOString()
    });

    res.json({ success: true, message: "Wishlist updated successfully" });
  } catch (err) {
    console.error("Error in /update_wishlist:", err);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// NOTIFICATION ROUTES

// Get donor-specific notifications
app.get("/get_donor_notifications", async (req, res) => {
  if (!req.session.userEmail) {
    return res.json([]);
  }

  try {
    const donSnapshot = await db.collection("Donors")
      .where("email", "==", req.session.userEmail)
      .limit(1)
      .get();
    
    if (donSnapshot.empty) {
      return res.json([]);
    }

    const donDoc = donSnapshot.docs[0];
    const donationsSnapshot = await donDoc.ref.collection("Donation_History")
      .where("Status", "in", ["Accepted", "Collected"])
      .orderBy("Date", "desc")
      .limit(20)
      .get();

    const notifications = [];
    const now = new Date();
    const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    donationsSnapshot.forEach(doc => {
      const donation = doc.data();
      const donationDate = new Date(donation.Date);
      
      // Only include recent donations (last 7 days)
      if (donationDate >= oneWeekAgo) {
        if (donation.Status === "Accepted") {
          notifications.push({
            id: `accept_${doc.id}`,
            type: "accepted",
            message: `Your donation was accepted by ${donation.Organization}. Collection scheduled for ${donation.Collection_Time || 'soon'}.`,
            timestamp: donation.Date,
            read: false
          });
        } else if (donation.Status === "Collected") {
          notifications.push({
            id: `collect_${doc.id}`,
            type: "collected", 
            message: `Your donation has been collected by ${donation.Organization}. Thank you for your contribution!`,
            timestamp: donation.Date,
            read: false
          });
        }
      }
    });

    // Add wishlist fulfillment notifications from database
    const fulfillmentsSnapshot = await db.collection("WishlistFulfillments")
      .where("donorEmail", "==", req.session.userEmail)
      .get();
    
    fulfillmentsSnapshot.forEach(doc => {
      const fulfillment = doc.data();
      notifications.push({
        id: `fulfill_${doc.id}`,
        type: "fulfillment",
        message: `You pledged to fulfill ${fulfillment.orgName}'s need: ${fulfillment.item} (${fulfillment.quantity})`,
        timestamp: fulfillment.timestamp,
        read: false
      });
    });

    res.json(notifications);
  } catch (err) {
    console.error("Error in /get_donor_notifications:", err);
    res.json([]);
  }
});

// Get organization-specific notifications
app.get("/get_org_notifications", async (req, res) => {
  if (!req.session.orgEmail) {
    return res.json([]);
  }

  try {
    const orgSnapshot = await db.collection("Organizations")
      .where("email", "==", req.session.orgEmail)
      .limit(1)
      .get();
    
    if (orgSnapshot.empty) {
      return res.json([]);
    }

    const orgDoc = orgSnapshot.docs[0];
    const orgData = orgDoc.data();
    
    // Get pending donations for notifications
    const pendingDonations = await orgDoc.ref.collection("Donation_History")
      .where("Status", "==", "Pending")
      .orderBy("Date", "desc")
      .limit(20)
      .get();

    const notifications = [];
    const now = new Date();
    const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    pendingDonations.forEach(doc => {
      const donation = doc.data();
      const donationDate = new Date(donation.Date);
      
      if (donationDate >= oneWeekAgo) {
        notifications.push({
          id: `new_${doc.id}`,
          type: "new_donation",
          message: `New donation request from ${donation.DonorName}: ${donation.ItemName} (${donation.Quantity})`,
          timestamp: donation.Date,
          read: false
        });
      }
    });

    // Get wishlist fulfillment notifications from database
    const fulfillmentsSnapshot = await db.collection("WishlistFulfillments")
      .where("orgName", "==", orgData.organization_name)
      .get();
    
    fulfillmentsSnapshot.forEach(doc => {
      const fulfillment = doc.data();
      notifications.push({
        id: `wish_${doc.id}`,
        type: "wishlist_fulfillment",
        message: `${fulfillment.donorName} pledged to fulfill your need: ${fulfillment.item} (${fulfillment.quantity})`,
        timestamp: fulfillment.timestamp,
        read: false
      });
    });

    res.json(notifications);
  } catch (err) {
    console.error("Error in /get_org_notifications:", err);
    res.json([]);
  }
});

// Store wishlist fulfillment in database
app.post("/store_fulfillment", async (req, res) => {
  try {
    const { orgName, item, quantity, donorName, donorEmail } = req.body;
    
    const fulfillmentData = {
      orgName,
      item, 
      quantity,
      donorName,
      donorEmail,
      timestamp: new Date().toISOString(),
      status: 'pledged'
    };

    // Store in Firestore database
    await db.collection("WishlistFulfillments").add(fulfillmentData);

    res.json({ success: true, message: "Fulfillment recorded" });
  } catch (err) {
    console.error("Error in /store_fulfillment:", err);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// Get wishlist fulfillments for organization
app.get("/get_wishlist_fulfillments", async (req, res) => {
  if (!req.session.orgEmail) {
    return res.json([]);
  }

  try {
    const orgSnapshot = await db.collection("Organizations")
      .where("email", "==", req.session.orgEmail)
      .limit(1)
      .get();
    
    if (orgSnapshot.empty) {
      return res.json([]);
    }

    const orgData = orgSnapshot.docs[0].data();
    const orgName = orgData.organization_name;
    
    // Get from Firestore database
    const fulfillmentsSnapshot = await db.collection("WishlistFulfillments")
      .where("orgName", "==", orgName)
      .get();
    
    const orgFulfillments = fulfillmentsSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    
    res.json(orgFulfillments);
  } catch (err) {
    console.error("Error in /get_wishlist_fulfillments:", err);
    res.json([]);
  }
});

// Update the fulfillNeed function to use the backend
app.post("/fulfill_need", async (req, res) => {
  if (!req.session.userEmail) {
    return res.status(401).json({ success: false, message: "Not logged in" });
  }

  try {
    const { orgName, item, quantity } = req.body;
    
    // Get donor details
    const donSnapshot = await db.collection("Donors")
      .where("email", "==", req.session.userEmail)
      .limit(1)
      .get();

    if (donSnapshot.empty) {
      return res.status(404).json({ success: false, message: "Donor not found" });
    }

    const donData = donSnapshot.docs[0].data();
    
    // Store fulfillment record
    await fetch('/store_fulfillment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orgName: orgName,
        item: item,
        quantity: quantity,
        donorName: donData.Donor_name,
        donorEmail: req.session.userEmail
      })
    });

    res.json({ 
      success: true, 
      message: `You're fulfilling ${orgName}'s need: ${item} (${quantity})`,
      redirectTo: determineRedirectUrl(item)
    });
  } catch (err) {
    console.error("Error in /fulfill_need:", err);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// Helper function to determine redirect URL
function determineRedirectUrl(item) {
  const foodItems = ['rice', 'wheat', 'flour', 'oil', 'sugar', 'milk', 'bread'];
  const isFood = foodItems.some(foodItem => item.toLowerCase().includes(foodItem));
  return isFood ? '/donat_food' : '/donat_grocy';
}

// DONOR & ORG HISTORY

// Donor History Route - Fix field names
app.get("/don_history", async (req, res) => {
  if (!req.session.userEmail) return res.redirect("/donlogin");
  try {
    const donSnapshot = await db.collection("Donors")
      .where("email", "==", req.session.userEmail)
      .limit(1)
      .get();
    if (donSnapshot.empty) return res.status(404).send("Donor not found");

    const donDoc = donSnapshot.docs[0];
    const donData = donDoc.data(); // Get donor data for address
    
    const donHisSnapshot = await donDoc.ref.collection("Donation_History").get();
    const don_his_data = donHisSnapshot.docs.map(doc => {
      const data = doc.data();
      
      // Build donor address from donor data
      const donorAddress = donData.street && donData.city ? 
        `${donData.street}, ${donData.city}, ${donData.dist}, ${donData.state} - ${donData.pincode}` : 
        "Address not available";
      
      return {
        ...data,
        Donate_to: data.Organization, 
        Donor_address: donorAddress,
        Items: data.ItemName || data.Item, 
        EachItem_Qty: data.Quantity,
        Organization_ph: "Contact organization directly"
      };
    });

    res.render("don_history", { 
      name: donData.Donor_name, 
      dataArr: { don_his_data } 
    });
  } catch (err) {
    console.error("Error in /don_history:", err);
    res.status(500).send("Internal Server Error");
  }
});

// Organization History 
app.get("/org_history", async (req, res) => {
  if (!req.session.orgEmail) return res.redirect("/orglogin");
  try {
    const orgSnapshot = await db.collection("Organizations")
      .where("email", "==", req.session.orgEmail)
      .limit(1)
      .get();
    if (orgSnapshot.empty) return res.status(404).send("Organization not found");

    const orgDoc = orgSnapshot.docs[0];
    const orgHisSnapshot = await orgDoc.ref.collection("Donation_History").get();
    
    const org_his_data = orgHisSnapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        OrderId: data.OrderId,
        Donation: data.Donation,
        ItemName: data.ItemName || data.Item || "Not specified",
        Quantity: data.Quantity || "Not specified",
        Organization: data.Organization,
        DonorName: data.DonorName || "Not available",
        DonorEmail: data.DonorEmail || "Not available",
        DonorAddress: data.DonorAddress || "Address not available",
        Status: data.Status,
        Date: data.Date,
        Collection_Time: data.Collection_Time || "Not specified"
      };
    });

    res.render("org_history", { 
      name: orgDoc.data().organization_name, 
      dataArr: { org_his_data } 
    });
  } catch (err) {
    console.error("Error in /org_history:", err);
    res.status(500).send("Internal Server Error");
  }
});

// REGISTER & LOGIN ROUTES

// Organization Registration
app.post("/org_register_submit", async (req, res) => {
  try {
    const { email, psw, c_psw, organization_name, org_id, owner_name, phone_no, state, district, city, street, pincode } = req.body;

    const orgQuery = await db.collection("Organizations").where("email", "==", email).get();
    if (!orgQuery.empty) return res.render("org_register", { sucState: false, errState: true, errMsg: "Organization Already Exists!" });
    if (psw !== c_psw) return res.render("org_register", { sucState: false, errState: true, errMsg: "Password Doesn't Match!" });

    await db.collection("Organizations").add({
      organization_name,
      organization_id: org_id,
      owner_name,
      email,
      password: ph.generate(psw),
      ph_no: phone_no,
      state,
      dist: district,
      city,
      street,
      pincode
    });

    res.render("org_register", { sucState: true, errState: false });
  } catch (err) {
    console.error("Error in /org_register_submit:", err);
    res.status(500).send("Internal Server Error");
  }
});


// Donor Registration
app.post("/don_register_submit", async (req, res) => {
  try {
    const { email, psw, c_psw, user_name, phone_no, state, district, city, street, pincode } = req.body;

    const donQuery = await db.collection("Donors").where("email", "==", email).get();
    if (!donQuery.empty) return res.render("don_register", { sucState: false, errState: true, errMsg: "Donor Already Exists!" });
    if (psw !== c_psw) return res.render("don_register", { sucState: false, errState: true, errMsg: "Password Doesn't Match!" });

    await db.collection("Donors").add({
      Donor_name: user_name,
      email,
      password: ph.generate(psw),
      ph_no: phone_no,
      state,
      dist: district,
      city,
      street,
      pincode,
    });

    res.render("don_register", { sucState: true, errState: false });
  } catch (err) {
    console.error("Error in /don_register_submit:", err);
    res.status(500).send("Internal Server Error");
  }
});

// Organization Login
app.post("/org_login_submit", async (req, res) => {
  try {
    const { org_id, email, psw } = req.body;

    const orgQuery = await db.collection("Organizations").where("email", "==", email).get();
    if (orgQuery.empty) return res.render("org_login", { errState: true, errMsg: "Owner not Found!" });

    const userData = orgQuery.docs[0].data();
    if (!ph.verify(psw, userData.password)) return res.render("org_login", { errState: true, errMsg: "Incorrect password!" });
    if (org_id !== userData.organization_id) return res.render("org_login", { errState: true, errMsg: "Organization not Found!" });

    req.session.orgEmail = email;

    const orgHisPending = await orgQuery.docs[0].ref.collection("Donation_History").where("Status", "==", "Pending").get();
    const org_his_data = orgHisPending.empty ? [] : orgHisPending.docs.map(doc => doc.data());

    res.render("org_home", { name: userData.organization_name, dataArr: { org_his_data } });
  } catch (err) {
    console.error("Error in /org_login_submit:", err);
    res.status(500).send("Internal Server Error");
  }
});

// Donor Login
app.post("/don_login_submit", async (req, res) => {
  try {
    const { email, psw } = req.body;

    const donQuery = await db.collection("Donors").where("email", "==", email).get();
    if (donQuery.empty) return res.render("don_login", { errState: true, errMsg: "Donor not Found!" });

    const userData = donQuery.docs[0].data();
    if (!ph.verify(psw, userData.password)) return res.render("don_login", { errState: true, errMsg: "Incorrect password!" });

    req.session.userEmail = email;
    res.render("don_home", { name: userData.Donor_name });
  } catch (err) {
    console.error("Error in /don_login_submit:", err);
    res.status(500).send("Internal Server Error");
  }
});

// LOGOUT
app.get("/logout", (req, res) => {
  req.session.destroy();
  res.render("intro");
});


// FOOD DONATION FORM ROUTE
app.get("/donat_food", async (req, res) => {
  if (!req.session.userEmail) return res.redirect("/donlogin");

  try {
    const donorSnap = await db
      .collection("Donors")
      .where("email", "==", req.session.userEmail)
      .limit(1)
      .get();
    if (donorSnap.empty) return res.redirect("/donlogin");

    const donDoc = donorSnap.docs[0];
    const don_details = donDoc.data();

    const orgSnap = await db.collection("Organizations").get();
    const org_data = orgSnap.docs.map((d) => d.data());

    res.render("food_donate_form", {
      don_details,
      dataArr: { org_data },
    });
  } catch (err) {
    console.error("❌ Error in /donat_food:", err);
    res.status(500).send("Internal Server Error");
  }
});



// GROCERY DONATION FORM ROUTE
app.get("/donat_grocy", async (req, res) => {
  if (!req.session.userEmail) return res.redirect("/donlogin");

  try {
    const donorSnap = await db
      .collection("Donors")
      .where("email", "==", req.session.userEmail)
      .limit(1)
      .get();
    if (donorSnap.empty) return res.redirect("/donlogin");

    const donDoc = donorSnap.docs[0];
    const don_details = donDoc.data();

    const orgSnap = await db.collection("Organizations").get();
    const org_data = orgSnap.docs.map((d) => d.data());

    res.render("grocery_donate_form", {
      don_details,
      dataArr: { org_data },
    });
  } catch (err) {
    console.error("❌ Error in /donat_grocy:", err);
    res.status(500).send("Internal Server Error");
  }
});

// FOOD DONATION SUBMIT ROUTE (with quantity units)
app.post("/donat_food_submit", async (req, res) => {
  if (!req.session.userEmail) return res.redirect("/donlogin");

  try {
    const { Donation, item, qty, orgname, qtyUnit } = req.body;

    const donSnapshot = await db.collection("Donors")
      .where("email", "==", req.session.userEmail)
      .limit(1)
      .get();
    if (donSnapshot.empty) return res.redirect("/donlogin");

    const donDoc = donSnapshot.docs[0];
    const donData = donDoc.data();

    const orgSnapshot = await db.collection("Organizations")
      .where("organization_name", "==", orgname)
      .limit(1)
      .get();
    if (orgSnapshot.empty) return res.send("Organization not found");

    const orgDoc = orgSnapshot.docs[0];
    const orgData = orgDoc.data();

    const OrderId = uniqId.time();
    if (!OrderId || OrderId.trim() === '') {
      console.error('❌ Generated empty OrderId');
      return res.status(500).send('Error generating donation ID');
    }
    console.log(`✅ Generated OrderId: ${OrderId}`);

    const timestamp = new Date().toLocaleString();

    // Combine quantity and unit for display
    const displayQuantity = qtyUnit ? `${qty} ${qtyUnit}` : qty;

    const donationData = {
      OrderId: OrderId,
      Donation: Donation,
      ItemName: item,
      Quantity: displayQuantity, // Use combined quantity with unit
      Organization: orgData.organization_name,
      OrganizationEmail: orgData.email,
      DonorName: donData.Donor_name,
      DonorEmail: donData.email,
      DonorAddress: `${donData.street}, ${donData.city}, ${donData.dist}, ${donData.state} - ${donData.pincode}`,
      Status: "Pending",
      Date: timestamp,  
      Pickup_Address: req.body.Pickup_Address,
      Contact_Number: req.body.Contact_Number,
    };

    console.log('📦 Donation data to save:', donationData);

    await donDoc.ref.collection("Donation_History").doc(OrderId).set(donationData);
    await orgDoc.ref.collection("Donation_History").doc(OrderId).set(donationData);

    console.log("✅ Food donation added with OrderId:", OrderId);
    res.redirect("/don_history");
  } catch (err) {
    console.error("❌ Error in /donat_food_submit:", err);
    res.status(500).send("Internal Server Error");
  }
});

// GROCERY DONATION SUBMIT ROUTE (with quantity units)
app.post("/donat_grocy_submit", async (req, res) => {
  if (!req.session.userEmail) return res.redirect("/donlogin");

  try {
    const { Donation, item, qty, orgname, qtyUnit } = req.body;

    const donSnapshot = await db.collection("Donors")
      .where("email", "==", req.session.userEmail)
      .limit(1)
      .get();
    if (donSnapshot.empty) return res.redirect("/donlogin");

    const donDoc = donSnapshot.docs[0];
    const donData = donDoc.data();

    const orgSnapshot = await db.collection("Organizations")
      .where("organization_name", "==", orgname)
      .limit(1)
      .get();
    if (orgSnapshot.empty) return res.send("Organization not found");

    const orgDoc = orgSnapshot.docs[0];
    const orgData = orgDoc.data();

    // ⭐ FIXED: Generate and validate OrderId
    const OrderId = uniqId.time();
    if (!OrderId || OrderId.trim() === '') {
      console.error('❌ Generated empty OrderId');
      return res.status(500).send('Error generating donation ID');
    }
    console.log(`✅ Generated OrderId: ${OrderId}`);

    const timestamp = new Date().toLocaleString();

   
    const displayQuantity = qtyUnit ? `${qty} ${qtyUnit}` : qty;

   
    const donationData = {
      OrderId: OrderId,
      Donation: Donation,
      ItemName: item,
      Quantity: displayQuantity, // Use combined quantity with unit
      Organization: orgData.organization_name,
      OrganizationEmail: orgData.email,
      DonorName: donData.Donor_name,
      DonorEmail: donData.email,
      DonorAddress: `${donData.street}, ${donData.city}, ${donData.dist}, ${donData.state} - ${donData.pincode}`,
      Status: "Pending",
      Date: timestamp,
      Pickup_Address: req.body.Pickup_Address,
      Contact_Number: req.body.Contact_Number,
    };

    console.log('📦 Grocery donation data to save:', donationData);

    await donDoc.ref.collection("Donation_History").doc(OrderId).set(donationData);
    await orgDoc.ref.collection("Donation_History").doc(OrderId).set(donationData);

    console.log("✅ Grocery donation added with OrderId:", OrderId);
    res.redirect("/don_history");
  } catch (err) {
    console.error("❌ Error in /donat_grocy_submit:", err);
    res.status(500).send("Internal Server Error");
  }
});

// DONATION STATUS UPDATE UTILITY


const updateStatusInBothHistories = async (orderId, orgEmail, newStatus, collectionTime = null) => {
  // Validate orderId
  if (!orderId || typeof orderId !== 'string' || orderId.trim() === '') {
    console.error('❌ Invalid orderId:', orderId);
    return false;
  }

  const trimmedOrderId = orderId.trim();
  let donorEmail = null;
  let found = false;
  const updatePayload = { Status: newStatus };

  if (collectionTime) {
    updatePayload.Collection_Time = collectionTime;
  }

  try {
    const orgSnapshot = await db
      .collection("Organizations")
      .where("email", "==", orgEmail)
      .limit(1)
      .get();

    if (orgSnapshot.empty) {
      console.error('❌ Organization not found with email:', orgEmail);
      return false;
    }

    const orgDoc = orgSnapshot.docs[0];
    console.log(`🔍 Looking for donation with ID: "${trimmedOrderId}" in org: ${orgDoc.data().organization_name}`);

    const orgDonationRef = orgDoc.ref.collection("Donation_History").doc(trimmedOrderId);
    const orgDonationSnap = await orgDonationRef.get();

    if (orgDonationSnap.exists) {
      const donationData = orgDonationSnap.data();
      
      donorEmail = donationData.DonorEmail || donationData.Donor_email || donationData.donorEmail;
      
      if (!donorEmail) {
        console.error('❌ No donor email found in donation record:', donationData);
        // Still update the organization record even if donor email is missing
        await orgDonationRef.update(updatePayload);
        console.log(`✅ Updated Organization record (donor email missing) for Order "${trimmedOrderId}"`);
        return true;
      }
      
      console.log(`📋 Found donation data with donor email: ${donorEmail}`);
      
      await orgDonationRef.update(updatePayload);
      console.log(`✅ Updated Organization ${orgDoc.data().organization_name} history for Order "${trimmedOrderId}"`);
      found = true;
    } else {
      console.log(`⚠️ No donation found in Organization history with ID "${trimmedOrderId}"`);
      return false;
    }

    if (donorEmail) {
      const donorSnapshot = await db
        .collection("Donors")
        .where("email", "==", donorEmail)
        .limit(1)
        .get();

      if (!donorSnapshot.empty) {
        const donorDoc = donorSnapshot.docs[0];
        const donorDonationRef = donorDoc.ref.collection("Donation_History").doc(trimmedOrderId);
        const donorDonationSnap = await donorDonationRef.get();

        if (donorDonationSnap.exists) {
          await donorDonationRef.update(updatePayload);
          console.log(`✅ Updated Donor ${donorDoc.data().Donor_name} history for Order "${trimmedOrderId}"`);
        } else {
          console.log(`⚠️ Donor history record not found with ID "${trimmedOrderId}" for Donor: ${donorEmail}`);
        }
      } else {
        console.log(`⚠️ Donor not found by email: ${donorEmail}`);
      }
    }

    return found;
  } catch (err) {
    console.error('❌ Error in updateStatusInBothHistories:', err);
    throw err;
  }
};

// DONATION STATUS UPDATE ROUTES

// ACCEPT donation request 
app.post("/donation_accept", async (req, res) => {
    if (!req.session.orgEmail) {
        return res.json({ success: false, msg: "Organization not logged in" });
    }

    const { orderid, time } = req.body;
    
    // Validate input
    if (!orderid || orderid.trim() === '') {
        return res.json({ success: false, msg: "Invalid donation ID" });
    }
    if (!time) {
        return res.json({ success: false, msg: "Collection time is required" });
    }

    try {
        console.log(`🔄 Accepting donation: ${orderid} with time: ${time} for org: ${req.session.orgEmail}`);
        
        const updated = await updateStatusInBothHistories(orderid, req.session.orgEmail, "Accepted", time);
        
        if (updated) {
            res.json({ success: true, msg: "Donation accepted and updated" });
        } else {
            res.json({ success: false, msg: "Donation not found or could not be updated." });
        }
    } catch (err) {
        console.error("❌ Error in /donation_accept:", err);
        res.json({ success: false, msg: "Server error: " + err.message });
    }
});

// COLLECT donation request
app.post("/donation_collect", async (req, res) => {
    if (!req.session.orgEmail) {
        return res.json({ success: false, msg: "Organization not logged in" });
    }

    const { orderId } = req.body;
    
    // Validate input
    if (!orderId || orderId.trim() === '') {
        return res.json({ success: false, msg: "Invalid donation ID" });
    }

    try {
        console.log(`🔄 Collecting donation: ${orderId} for org: ${req.session.orgEmail}`);
        
        const updated = await updateStatusInBothHistories(orderId, req.session.orgEmail, "Collected");

        if (updated) {
            res.json({ success: true, msg: "Donation collected and updated" });
        } else {
            res.json({ success: false, msg: "Donation not found or could not be updated." });
        }
    } catch (err) {
        console.error("❌ Error in /donation_collect:", err);
        res.json({ success: false, msg: "Server error: " + err.message });
    }
});


// DELETE DONATION ROUTE 
app.post("/delete_donation", async (req, res) => {

    if (!req.session.userEmail && !req.session.orgEmail) {
        return res.json({
            success: false,
            msg: "Not logged in"
        });
    }

    const { orderId } = req.body;

    if (!orderId || orderId.trim() === '') {
        return res.json({
            success: false,
            msg: "Invalid donation ID"
        });
    }

    try {
        const trimmedOrderId = orderId.trim();

        console.log(`🗑️ Deleting donation: ${trimmedOrderId}`);

        // Delete from donor's history
        if (req.session.userEmail) {

            const donSnapshot = await db.collection("Donors")
                .where("email", "==", req.session.userEmail)
                .limit(1)
                .get();

            if (donSnapshot.empty) {
                return res.json({
                    success: false,
                    msg: "Donor not found"
                });
            }

            const donDoc = donSnapshot.docs[0];

            const donationRef = donDoc.ref
                .collection("Donation_History")
                .doc(trimmedOrderId);

            const donationDoc = await donationRef.get();

            if (!donationDoc.exists) {
                return res.json({
                    success: false,
                    msg: "Donation not found"
                });
            }

            // Allow deletion only if status is Accepted
            if (donationDoc.data().Status !== "Accepted") {
                return res.json({
                    success: false,
                    msg: "Only accepted donations can be removed"
                });
            }

            await donationRef.delete();

            console.log(`✅ Deleted from donor history: ${trimmedOrderId}`);
        }

        // Keep existing organization-side deletion behavior
        if (req.session.orgEmail) {

            const orgSnapshot = await db.collection("Organizations")
                .where("email", "==", req.session.orgEmail)
                .limit(1)
                .get();

            if (!orgSnapshot.empty) {
                const orgDoc = orgSnapshot.docs[0];

                await orgDoc.ref
                    .collection("Donation_History")
                    .doc(trimmedOrderId)
                    .delete();

                console.log(`✅ Deleted from organization history: ${trimmedOrderId}`);
            }
        }

        res.json({
            success: true,
            msg: "Donation deleted successfully"
        });

    } catch (err) {
        console.error("❌ Error in /delete_donation:", err);

        res.json({
            success: false,
            msg: "Server error: " + err.message
        });
    }
});

// GET RECENT DONATIONS ROUTE 
app.get("/get_recent_donations", async (req, res) => {
  if (!req.session.userEmail) {
    return res.json([]);
  }

  try {
    const donSnapshot = await db.collection("Donors")
      .where("email", "==", req.session.userEmail)
      .limit(1)
      .get();
    
    if (donSnapshot.empty) {
      return res.json([]);
    }

    const donDoc = donSnapshot.docs[0];
    const donationsSnapshot = await donDoc.ref.collection("Donation_History")
      .orderBy("Date", "desc")
      .limit(10) 
      .get();

    const donations = [];
    donationsSnapshot.forEach(doc => {
      donations.push({
        ...doc.data(),
        id: doc.id 
      });
    });

    res.json(donations);
  } catch (err) {
    console.error("❌ Error in /get_recent_donations:", err);
    res.json([]);
  }
});

// SERVER 
app.listen(5000, () => console.log("Server running on port 5000"));