<span class="look">আগে দেখে নিন:
    <button class="link" formaction="{{ $to }}" formtarget="_blank">English</button>
    <button class="link" formaction="{{ $to.(str_contains($to, '?') ? '&' : '?') }}lang=bn" formtarget="_blank">বাংলা</button>
</span>
