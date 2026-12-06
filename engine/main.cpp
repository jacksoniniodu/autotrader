// Deterministic, one-symbol, long-only paper replay. Money is stored in cents.
#include <charconv>
#include <cmath>
#include <cstdint>
#include <deque>
#include <iomanip>
#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>

using Cents = std::int64_t;
constexpr Cents initial_cash = 2'500'000;
constexpr int lot = 10;

struct Tick {
    std::string time;
    Cents price;
};

int number(const std::string& value) {
    int result = 0;
    const auto parsed = std::from_chars(value.data(), value.data() + value.size(), result);
    if (parsed.ec != std::errc() || parsed.ptr != value.data() + value.size()) {
        throw std::runtime_error("Expected an integer");
    }
    return result;
}

std::vector<Tick> read_ticks(std::istream& input) {
    std::string line;
    if (!std::getline(input, line)) throw std::runtime_error("Missing CSV header");
    if (!line.empty() && line.back() == '\r') line.pop_back();
    if (line != "time,price_cents") throw std::runtime_error("Expected time,price_cents");
    std::vector<Tick> ticks;
    while (std::getline(input, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        if (line.size() < 7 || line[2] != ':' || line[5] != ',') {
            throw std::runtime_error("Invalid price row");
        }
        const std::string time = line.substr(0, 5);
        if (time.find_first_not_of("0123456789:") != std::string::npos ||
            number(time.substr(0, 2)) > 23 || number(time.substr(3, 2)) > 59 ||
            (!ticks.empty() && ticks.back().time >= time)) {
            throw std::runtime_error("Times must be valid, distinct, and increasing");
        }
        const Cents price = number(line.substr(6));
        if (price <= 0) throw std::runtime_error("Prices must be positive");
        ticks.push_back({time, price});
    }
    if (ticks.empty()) throw std::runtime_error("The session is empty");
    return ticks;
}

class MovingWindow {
public:
    explicit MovingWindow(int length) : length_(length) {}
    void add(Cents price) {
        prices_.push_back(price);
        sum_ += price;
        if (static_cast<int>(prices_.size()) > length_) {
            sum_ -= prices_.front();
            prices_.pop_front();
        }
    }
    bool ready() const { return static_cast<int>(prices_.size()) == length_; }
    Cents total() const { return sum_; }
    void write_average() const {
        if (ready()) std::cout << static_cast<double>(sum_) / length_;
        else std::cout << "null";
    }
private:
    int length_;
    Cents sum_ = 0;
    std::deque<Cents> prices_;
};

struct PendingOrder {
    int side = 0;
    std::string signal_time;
};

void replay(const std::vector<Tick>& ticks, int fast_length, int slow_length) {
    MovingWindow fast(fast_length), slow(slow_length);
    Cents cash = initial_cash;
    int shares = 0;
    int last_regime = 0;
    PendingOrder pending;
    std::cout << std::setprecision(12) << "{\"initialCashCents\":" << initial_cash
              << ",\"lotSize\":" << lot << ",\"fastWindow\":" << fast_length
              << ",\"slowWindow\":" << slow_length << ",\"ticks\":[";
    for (std::size_t index = 0; index < ticks.size(); ++index) {
        const auto& tick = ticks[index];
        if (index != 0) std::cout << ',';
        std::cout << "{\"time\":\"" << tick.time << "\",\"priceCents\":" << tick.price
                  << ",\"fill\":";
        if (pending.side == 0) {
            std::cout << "null";
        } else if (pending.side == 1 && tick.price * lot > cash) {
            std::cout << "null";
        } else {
            const int quantity = pending.side == 1 ? lot : shares;
            shares += pending.side * quantity;
            cash -= pending.side * quantity * tick.price;
            std::cout << "{\"side\":\"" << (pending.side == 1 ? "buy" : "sell")
                      << "\",\"shares\":" << quantity << ",\"signalTime\":\""
                      << pending.signal_time << "\"}";
        }
        const bool rejected = pending.side == 1 && shares == 0;
        std::cout << ",\"rejectedForCash\":" << (rejected ? "true" : "false");
        pending = {};
        fast.add(tick.price);
        slow.add(tick.price);
        std::cout << ",\"fastCents\":"; fast.write_average();
        std::cout << ",\"slowCents\":"; slow.write_average();
        int signal = 0;
        if (slow.ready()) {
            // Compare fractions exactly. An equal average retains the last regime.
            const Cents difference = fast.total() * slow_length - slow.total() * fast_length;
            const int regime = (difference > 0) - (difference < 0);
            if (regime != 0) {
                if (last_regime != 0 && last_regime != regime) signal = regime;
                last_regime = regime;
            }
        }
        std::cout << ",\"signal\":";
        if (signal == 0) {
            std::cout << "null";
        } else {
            const bool at_target = (signal == 1) == (shares > 0);
            const char* status;
            if (at_target) status = "at_target";
            else if (index + 1 == ticks.size()) status = "expired";
            else {
                status = "queued";
                pending = {signal, tick.time};
            }
            std::cout << "{\"side\":\"" << (signal == 1 ? "buy" : "sell")
                      << "\",\"status\":\"" << status << "\"}";
        }
        std::cout << ",\"cashCents\":" << cash << ",\"shares\":" << shares
                  << ",\"equityCents\":" << cash + tick.price * shares << '}';
    }
    std::cout << "]}\n";
}

int main(int argc, char* argv[]) {
    try {
        if (argc != 3) throw std::runtime_error("Usage: replay FAST_WINDOW SLOW_WINDOW < prices.csv");
        const int fast = number(argv[1]), slow = number(argv[2]);
        if (fast < 1 || fast >= slow || slow > 390) {
            throw std::runtime_error("Expected 1 <= FAST_WINDOW < SLOW_WINDOW <= 390");
        }
        replay(read_ticks(std::cin), fast, slow);
        return 0;
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}
