// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console} from "forge-std/Script.sol";
import {DeepSignalGame} from "../src/DeepSignalGame.sol";
import {DeepSignalRewards} from "../src/DeepSignalRewards.sol";
import {IERC20} from "@openzeppelin-contracts/token/ERC20/IERC20.sol";
import {ERC7984ERC20WrapperMock} from "@openzeppelin/confidential-contracts/mocks/token/ERC7984ERC20WrapperMock.sol";
import {ERC20Mock} from "@openzeppelin/confidential-contracts/mocks/token/ERC20Mock.sol";

/// @title DEEP SIGNAL deploy script
/// @notice Deploys DeepSignalGame, then DeepSignalRewards wired to it.
///         Signer comes from `--account` on the forge script command line;
///         never put a private key in this script or in .env.
///         Sepolia (chain id 11155111): uses the real cUSDTMock wrapper.
///         Any other chain (e.g. local anvil 31337): deploys mock USDTMock +
///         mock cUSDTMock wrapper for local testing.
///         Writes a JSON manifest to deployments/<chainId>.json.
/// @dev Run (dry):  forge script script/Deploy.s.sol --rpc-url sepolia
///     Run (live):  forge script script/Deploy.s.sol --rpc-url sepolia \
///                     --account <name> --broadcast
contract Deploy is Script {
    /// @notice cUSDTMock wrapper on Sepolia (Zama protocol registry).
    address public constant SEPOLIA_CUSDT_WRAPPER = 0x4E7B06D78965594eB5EF5414c357ca21E1554491;
    /// @notice Underlying USDTMock on Sepolia (for reference only).
    address public constant SEPOLIA_USDT_MOCK = 0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0;

    uint256 public constant SEPOLIA_CHAIN_ID = 11155111;

    function run() external {
        uint256 chainId = block.chainid;
        address token;
        address underlying;

        vm.startBroadcast();

        if (chainId == SEPOLIA_CHAIN_ID) {
            token = SEPOLIA_CUSDT_WRAPPER;
            underlying = SEPOLIA_USDT_MOCK;
            console.log("Network: Sepolia (chain id 11155111)");
            console.log("Using live cUSDTMock wrapper:", token);
        } else {
            console.log("Network: local/dev chain id", chainId);
            console.log("Deploying mock USDTMock + mock cUSDTMock wrapper...");
            ERC20Mock mockUnderlying = new ERC20Mock("USDTMock", "USDT", 6);
            underlying = address(mockUnderlying);
            ERC7984ERC20WrapperMock mockWrapper =
                new ERC7984ERC20WrapperMock(IERC20(underlying), "cUSDTMock", "cUSDT", "");
            token = address(mockWrapper);
            console.log("Mock underlying USDTMock:", underlying);
            console.log("Mock cUSDTMock wrapper:", token);
        }

        DeepSignalGame game = new DeepSignalGame(token);
        console.log("DeepSignalGame:", address(game));
        console.log("Game token (cUSDTMock):", token);

        DeepSignalRewards rewards = new DeepSignalRewards(address(game), token);
        console.log("DeepSignalRewards:", address(rewards));

        // Season 1: no cap by default (0 = uncapped); the owner can call
        // startSeason(1, cap) / setSeasonCap after deployment.
        rewards.startSeason(1, 0);
        console.log("Season 1 started (uncapped)");

        vm.stopBroadcast();

        string memory obj = vm.serializeAddress("deployments", "game", address(game));
        obj = vm.serializeAddress("deployments", "rewards", address(rewards));
        obj = vm.serializeAddress("deployments", "token", token);
        obj = vm.serializeAddress("deployments", "underlying", underlying);
        obj = vm.serializeAddress("deployments", "deployer", msg.sender);
        obj = vm.serializeUint("deployments", "chainId", chainId);
        obj = vm.serializeUint("deployments", "seasonId", 1);

        string memory path = string.concat("deployments/", vm.toString(chainId), ".json");
        vm.writeJson(obj, path);
        console.log("Manifest written to:", path);
    }
}
