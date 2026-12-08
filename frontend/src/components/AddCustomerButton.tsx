import { useState, FormEvent, ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DUPLICATE_CUSTOMER_EMAIL_MESSAGE, type Customer, useCustomers } from "@/contexts/CustomersContext";
import { Plus, UserPlus, Upload, User, X } from "lucide-react";
import { toast } from "sonner";
import { uploadImageToCloudinary } from '@/services/cloudinaryUploadService';
import { ImageUploadHint } from '@/components/ImageUploadHint';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatIndianPhoneInput, validateIndianPhone, validateName, validateEmail } from "@/utils/validation";
import { useAuth } from '@/contexts/AuthContext-Loginpage';

interface AddCustomerButtonProps {
  variant?: "default" | "outline" | "secondary" | "ghost" | "link" | "salon" | "destructive" | "elegant";
  className?: string;
  onCustomerAdded?: (customer: Customer) => void;
  shopId?: string;
}

interface FormData {
  name: string;
  phone: string;
  email: string;
  gender: 'male' | 'female';
  preferredServices: string;
  notes: string;
  photo: string;
}

export function AddCustomerButton({ 
  variant = "default", 
  className = "", 
  onCustomerAdded, 
  shopId,
  children 
}: React.PropsWithChildren<AddCustomerButtonProps>) {
  const [isOpen, setIsOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [formData, setFormData] = useState<FormData>({
    name: "",
    phone: "",
    email: "",
    gender: "male",
    preferredServices: "",
    notes: "",
    photo: ""
  });
  
  const { addCustomer, checkDuplicateCustomer } = useCustomers();
  const { user } = useAuth();

  const handleChange = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'email') setEmailError("");
    setFormData(prev => ({
      ...prev,
      [name]: name === 'phone' ? formatIndianPhoneInput(value) : value
    }));
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const photo = await uploadImageToCloudinary(file, 'saloniq/admin/customers', 'customer', user?.role === 'STAFF' ? 'branch-customer' : 'staff');
        setFormData(prev => ({ ...prev, photo }));
      }
      catch (error) { toast.error(error instanceof Error ? error.message : 'Photo upload failed.'); }
    }
  };

  const handleSelectChange = (name: keyof FormData, value: string) => {
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const resetForm = () => {
    setEmailError("");
    setFormData({
      name: "",
      phone: "",
      email: "",
      gender: "male",
      preferredServices: "",
      notes: "",
      photo: ""
    });
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;

    const nameVal = validateName(formData.name, 'Customer name');
    if (!nameVal.isValid) {
      toast.error(nameVal.error);
      return;
    }

    const phoneVal = validateIndianPhone(formData.phone);
    if (!phoneVal.isValid) {
      toast.error(phoneVal.error);
      return;
    }

    if (formData.email.trim()) {
      const emailVal = validateEmail(formData.email);
      if (!emailVal.isValid) {
        toast.error(emailVal.error);
        return;
      }
    }
    
    setIsSubmitting(true);
    
    try {
      const existingCustomer = await checkDuplicateCustomer(formData.phone, null, shopId);
      if (existingCustomer) {
        if (onCustomerAdded) {
          setIsOpen(false);
          resetForm();
          onCustomerAdded(existingCustomer);
          toast.info('Customer already exists in this branch and was selected for the booking.');
        } else {
          toast.error('A customer with this mobile number already exists in this branch.');
        }
        return;
      }
      const normalizedEmail = formData.email.trim().toLowerCase();
      if (normalizedEmail) {
        const duplicate = await checkDuplicateCustomer(null, normalizedEmail);
        if (duplicate) {
          setEmailError(DUPLICATE_CUSTOMER_EMAIL_MESSAGE);
          toast.error(DUPLICATE_CUSTOMER_EMAIL_MESSAGE);
          return;
        }
      }

      // Create customer data without the id (let the context handle it)
      const newCustomer = {
        name: formData.name.trim(),
        phone: formData.phone.trim(),
        email: normalizedEmail,
        gender: formData.gender,
        preferredServices: formData.preferredServices.split(',').map(s => s.trim()).filter(Boolean),
        notes: formData.notes.trim(),
        photo: formData.photo || "",
        shopId,
      };
      
      const savedCustomer = await addCustomer(newCustomer);
      
      toast.success("Customer added successfully!");
      setIsOpen(false);
      resetForm();
      
      if (onCustomerAdded) {
        onCustomerAdded(savedCustomer);
      }
    } catch (error) {
      console.error("Error adding customer:", error);
      const message = error instanceof Error ? error.message : "Failed to add customer. Please try again.";
      if (message.toLowerCase().includes('email') && (message.toLowerCase().includes('exists') || message.toLowerCase().includes('duplicate'))) {
        setEmailError(DUPLICATE_CUSTOMER_EMAIL_MESSAGE);
        toast.error(DUPLICATE_CUSTOMER_EMAIL_MESSAGE);
      } else {
        toast.error(message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button variant={variant} className={className} onClick={() => setIsOpen(true)}>
          {children || (
            <>
              <UserPlus className="h-4 w-4 mr-2" />
              Add Customer
            </>
          )}
        </Button>
      </DialogTrigger>
      <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-lg max-h-[90vh] overflow-y-auto p-4 sm:p-6 rounded-2xl">
        <DialogHeader>
          <DialogTitle>Add New Customer</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Customer Photo</Label>
              <div className="flex items-center space-x-4">
                <div className="relative h-20 w-20 rounded-full border-2 border-dashed border-muted-foreground/25 flex items-center justify-center overflow-hidden">
                  {formData.photo ? (
                    <img 
                      src={formData.photo} 
                      alt="Customer preview" 
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="text-center p-2">
                      <User className="h-6 w-6 mx-auto text-muted-foreground" />
                      <span className="text-xs text-muted-foreground">Preview</span>
                    </div>
                  )}
                </div>
                <div>
                  <input
                    type="file"
                    id="customerPhoto"
                    accept="image/*"
                    className="hidden"
                    onChange={handlePhotoUpload}
                  />
                  <ImageUploadHint kind="profile" />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-1"
                    onClick={() => document.getElementById('customerPhoto')?.click()}
                  >
                    <Upload className="h-4 w-4 mr-2" />
                    {formData.photo ? 'Change Photo' : 'Upload Photo'}
                  </Button>
                  {formData.photo && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="mt-1 ml-2 text-destructive hover:text-destructive"
                      onClick={() => setFormData(prev => ({ ...prev, photo: '' }))}
                    >
                      <X className="h-4 w-4 mr-1" />
                      Remove
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <div>
              <Label htmlFor="name">Name *</Label>
              <Input 
                id="name"
                name="name"
                placeholder="Customer name"
                value={formData.name}
                onChange={handleChange}
                required 
              />
            </div>
          </div>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <div>
              <Label htmlFor="phone">Phone *</Label>
              <Input 
                id="phone"
                name="phone"
                placeholder="10-digit mobile number"
                value={formData.phone}
                onChange={handleChange}
                required
                type="tel"
                inputMode="numeric"
                maxLength={10}
                pattern="^[6-9][0-9]{9}$"
                title="Please enter a valid 10-digit Indian phone number starting with 6, 7, 8, or 9"
              />
              <span className="text-[10px] text-muted-foreground block mt-1">
                Must be 10 digits starting with 6, 7, 8, or 9
              </span>
            </div>
            
            <div>
              <Label htmlFor="gender">Gender</Label>
              <Select 
                value={formData.gender} 
                onValueChange={(value: 'male' | 'female') => handleSelectChange('gender', value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select gender" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="male">Male</SelectItem>
                  <SelectItem value="female">Female</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          
          <div>
            <Label htmlFor="email">Email</Label>
            <Input 
              id="email"
              name="email"
              type="email"
              placeholder="Email address"
              value={formData.email}
              onChange={handleChange}
              aria-invalid={Boolean(emailError)}
              aria-describedby={emailError ? "add-customer-email-error" : undefined}
            />
            {emailError && <p id="add-customer-email-error" className="mt-1 text-xs font-medium text-destructive" role="alert">{emailError}</p>}
          </div>
          
          <div>
            <Label htmlFor="preferredServices">Preferred Services</Label>
            <Input 
              id="preferredServices"
              name="preferredServices"
              placeholder="e.g., Haircut, Facial, Massage"
              value={formData.preferredServices}
              onChange={handleChange}
            />
            <p className="text-xs text-muted-foreground mt-1">Separate multiple services with commas</p>
          </div>
          
          <div>
            <Label htmlFor="notes">Notes</Label>
            <textarea
              id="notes"
              name="notes"
              className="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              placeholder="Additional notes"
              value={formData.notes}
              onChange={handleChange}
            />
          </div>
          
          <DialogFooter className="flex flex-col-reverse sm:flex-row gap-2 pt-2">
            <Button 
              type="button" 
              variant="outline" 
              onClick={() => setIsOpen(false)}
              disabled={isSubmitting}
              className="w-full sm:w-auto h-9 min-h-[40px] text-xs font-semibold"
            >
              Cancel
            </Button>
            <Button 
              type="submit"
              disabled={isSubmitting || !formData.name.trim() || !formData.phone.trim()}
              className="w-full sm:w-auto h-9 min-h-[40px] bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs"
            >
              {isSubmitting ? 'Adding...' : 'Add Customer'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
