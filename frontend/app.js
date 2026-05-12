/**
 * Token Distributor — Frontend Application
 * Connects to MetaMask and lets users buy (Option 1) or claim (Option 2) tokens.
 */
(function () {
  "use strict";

  // ── DOM Elements ──────────────────────────────────────────────
  const btnConnect     = document.getElementById("btn-connect");
  const statusBar      = document.getElementById("status-bar");
  const cardInfo       = document.getElementById("card-info");
  const cardBuy        = document.getElementById("card-buy");
  const cardClaim      = document.getElementById("card-claim");

  const infoWallet     = document.getElementById("info-wallet");
  const infoSupply     = document.getElementById("info-supply");
  const infoRate       = document.getElementById("info-rate");
  const infoClaimAmt   = document.getElementById("info-claim-amount");
  const infoClaimFee   = document.getElementById("info-claim-fee");
  const infoCooldown   = document.getElementById("info-cooldown");

  const buyAmountInput = document.getElementById("buy-amount");
  const buyEstimate    = document.getElementById("buy-estimate");
  const btnBuy         = document.getElementById("btn-buy");

  const claimCooldownEl = document.getElementById("claim-cooldown");
  const claimEstimate   = document.getElementById("claim-estimate");
  const btnClaim        = document.getElementById("btn-claim");

  const linkContract   = document.getElementById("link-contract");

  // ── State ─────────────────────────────────────────────────────
  let provider, signer, contract;
  let contractData = {};
  let cooldownTimer = null;

  // ── Helpers ───────────────────────────────────────────────────
  function showStatus(msg, type) {
    statusBar.textContent = msg;
    statusBar.className = type; // "info" | "success" | "error"
  }

  function clearStatus() {
    statusBar.className = "";
    statusBar.textContent = "";
    statusBar.style.display = "none";
  }

  function shortAddr(addr) {
    return addr.slice(0, 6) + "…" + addr.slice(-4);
  }

  function fmtTokens(wei) {
    return Number(ethers.formatUnits(wei, CONFIG.TOKEN_DECIMALS)).toLocaleString(
      undefined, { maximumFractionDigits: 2 }
    );
  }

  function fmtBNB(wei) {
    return ethers.formatEther(wei);
  }

  function fmtCooldown(seconds) {
    if (seconds <= 0) return "None";
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    const parts = [];
    if (h) parts.push(h + "h");
    if (m) parts.push(m + "m");
    if (s || parts.length === 0) parts.push(s + "s");
    return parts.join(" ");
  }

  // ── Connect Wallet ────────────────────────────────────────────
  async function connectWallet() {
    if (typeof window.ethereum === "undefined") {
      showStatus("MetaMask not detected. Please install MetaMask.", "error");
      return;
    }

    try {
      showStatus("Connecting wallet…", "info");

      // Request accounts
      const accounts = await window.ethereum.request({
        method: "eth_requestAccounts",
      });

      // Check / switch chain
      const chainId = await window.ethereum.request({ method: "eth_chainId" });
      if (chainId !== CONFIG.CHAIN_ID) {
        try {
          await window.ethereum.request({
            method: "wallet_switchEthereumChain",
            params: [{ chainId: CONFIG.CHAIN_ID }],
          });
        } catch (switchErr) {
          // Chain not added — try to add it
          if (switchErr.code === 4902) {
            await window.ethereum.request({
              method: "wallet_addEthereumChain",
              params: [
                {
                  chainId: CONFIG.CHAIN_ID,
                  chainName: CONFIG.CHAIN_NAME,
                  nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
                  rpcUrls: [CONFIG.RPC_URL],
                  blockExplorerUrls: [CONFIG.BLOCK_EXPLORER],
                },
              ],
            });
          } else {
            throw switchErr;
          }
        }
      }

      provider = new ethers.BrowserProvider(window.ethereum);
      signer = await provider.getSigner();
      contract = new ethers.Contract(CONFIG.CONTRACT_ADDRESS, DISTRIBUTOR_ABI, signer);

      // Update UI
      const addr = await signer.getAddress();
      infoWallet.textContent = shortAddr(addr);
      btnConnect.textContent = shortAddr(addr);
      btnConnect.disabled = true;

      linkContract.href =
        CONFIG.BLOCK_EXPLORER + "/address/" + CONFIG.CONTRACT_ADDRESS;

      await loadContractData();
      await updateClaimStatus();

      cardInfo.style.display = "block";
      cardBuy.style.display = "block";
      cardClaim.style.display = "block";
      btnBuy.disabled = false;

      clearStatus();
      showStatus("Wallet connected!", "success");
      setTimeout(clearStatus, 3000);
    } catch (err) {
      console.error(err);
      showStatus("Connection failed: " + (err.reason || err.message), "error");
    }
  }

  // ── Load Contract Data ────────────────────────────────────────
  async function loadContractData() {
    const [tokensPerBNB, claimAmount, claimFee, cooldown, balance] =
      await Promise.all([
        contract.tokensPerBNB(),
        contract.claimAmount(),
        contract.claimFee(),
        contract.claimCooldown(),
        contract.getContractTokenBalance(),
      ]);

    contractData = { tokensPerBNB, claimAmount, claimFee, cooldown, balance };

    infoSupply.textContent = fmtTokens(balance) + " " + CONFIG.TOKEN_SYMBOL;
    infoRate.textContent =
      fmtTokens(tokensPerBNB) + " " + CONFIG.TOKEN_SYMBOL + " / BNB";
    infoClaimAmt.textContent =
      fmtTokens(claimAmount) + " " + CONFIG.TOKEN_SYMBOL;
    infoClaimFee.textContent = fmtBNB(claimFee) + " BNB";
    infoCooldown.textContent = fmtCooldown(Number(cooldown));

    claimEstimate.innerHTML =
      "You will receive <strong>" +
      fmtTokens(claimAmount) + " " + CONFIG.TOKEN_SYMBOL +
      "</strong>. Fee: <strong>" +
      fmtBNB(claimFee) +
      " BNB</strong>";
  }

  // ── Update Claim Cooldown ─────────────────────────────────────
  async function updateClaimStatus() {
    if (!contract || !signer) return;
    const addr = await signer.getAddress();
    const canClaimNow = await contract.canClaim(addr);

    if (canClaimNow) {
      claimCooldownEl.textContent = "✓ Ready to claim";
      claimCooldownEl.className = "cooldown-badge ready";
      btnClaim.disabled = false;
      if (cooldownTimer) clearInterval(cooldownTimer);
    } else {
      btnClaim.disabled = true;
      let remaining = Number(await contract.secondsUntilNextClaim(addr));

      function tick() {
        if (remaining <= 0) {
          claimCooldownEl.textContent = "✓ Ready to claim";
          claimCooldownEl.className = "cooldown-badge ready";
          btnClaim.disabled = false;
          clearInterval(cooldownTimer);
          return;
        }
        claimCooldownEl.textContent = "⏳ Next claim in " + fmtCooldown(remaining);
        claimCooldownEl.className = "cooldown-badge waiting";
        remaining--;
      }

      tick();
      cooldownTimer = setInterval(tick, 1000);
    }
  }

  // ── Option 1: Buy Tokens ──────────────────────────────────────
  buyAmountInput.addEventListener("input", function () {
    const val = buyAmountInput.value;
    if (!val || Number(val) <= 0 || !contractData.tokensPerBNB) {
      buyEstimate.textContent = "You will receive: —";
      return;
    }
    try {
      const bnbWei = ethers.parseEther(val);
      const tokens = (bnbWei * contractData.tokensPerBNB) / ethers.parseEther("1");
      buyEstimate.textContent =
        "You will receive: " + fmtTokens(tokens) + " " + CONFIG.TOKEN_SYMBOL;
    } catch {
      buyEstimate.textContent = "You will receive: —";
    }
  });

  async function buyTokens() {
    const val = buyAmountInput.value;
    if (!val || Number(val) <= 0) {
      showStatus("Enter a BNB amount.", "error");
      return;
    }

    try {
      btnBuy.disabled = true;
      showStatus("Confirm the transaction in MetaMask…", "info");

      const tx = await contract.buyTokens({ value: ethers.parseEther(val) });
      showStatus("Transaction sent. Waiting for confirmation…", "info");
      await tx.wait();

      showStatus("Tokens purchased successfully!", "success");
      buyAmountInput.value = "";
      buyEstimate.textContent = "You will receive: —";
      await loadContractData();
    } catch (err) {
      console.error(err);
      if (err.code === "ACTION_REJECTED") {
        showStatus("Transaction cancelled.", "error");
      } else {
        showStatus("Purchase failed: " + (err.reason || err.message), "error");
      }
    } finally {
      btnBuy.disabled = false;
    }
  }

  // ── Option 2: Claim Tokens ────────────────────────────────────
  async function claimTokens() {
    try {
      btnClaim.disabled = true;
      showStatus("Confirm the transaction in MetaMask…", "info");

      const tx = await contract.claimTokens({ value: contractData.claimFee });
      showStatus("Transaction sent. Waiting for confirmation…", "info");
      await tx.wait();

      showStatus("Tokens claimed successfully!", "success");
      await loadContractData();
      await updateClaimStatus();
    } catch (err) {
      console.error(err);
      if (err.code === "ACTION_REJECTED") {
        showStatus("Transaction cancelled.", "error");
      } else {
        showStatus("Claim failed: " + (err.reason || err.message), "error");
      }
      btnClaim.disabled = false;
    }
  }

  // ── Event Listeners ───────────────────────────────────────────
  btnConnect.addEventListener("click", connectWallet);
  btnBuy.addEventListener("click", buyTokens);
  btnClaim.addEventListener("click", claimTokens);

  // Handle account/chain changes
  if (window.ethereum) {
    window.ethereum.on("accountsChanged", () => window.location.reload());
    window.ethereum.on("chainChanged", () => window.location.reload());
  }
})();
